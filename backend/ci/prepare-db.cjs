// Prepares the MySQL service container that GitLab CI starts next to the job.
//
// Two problems this solves:
//
//  1. Timing. The MySQL container needs roughly ten seconds before it accepts
//     connections, while the job script starts immediately. Without waiting,
//     the suite fails at random -- the worst kind of pipeline, because people
//     learn to re-run it instead of trusting it.
//
//  2. Schema. db/init.sql is run automatically by Docker Compose, which mounts
//     it into /docker-entrypoint-initdb.d. A CI service container gets no such
//     mount, so the tables have to be created here.
//
// Lives under backend/ so that require() finds mysql2: Node resolves
// modules from the script's own directory upwards, not from the working
// directory, and node_modules only exists inside backend/.
//
// Run from backend/:  node ci/prepare-db.cjs

const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const mysql = require('mysql2/promise');

const credentials = {
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'admin',
  password: process.env.DB_PASSWORD || 'admin_password',
  database: process.env.DB_NAME || 'lostandfound',
};

// Where a service container can be reached depends on the runner's executor,
// which a project cannot choose:
//
//   docker      separate container on a shared network -> the alias, "db"
//   kubernetes  same pod as the job                    -> 127.0.0.1
//   shell       services are ignored entirely          -> nothing works
//
// Rather than guess, try each in turn and report which one answered. The
// winning host is written to .ci-db-host so the job can point the test suite
// at the same place.
const CANDIDATE_HOSTS = [
  ...new Set([process.env.DB_HOST, 'db', '127.0.0.1', 'localhost'].filter(Boolean)),
];

const ROUNDS = 30;
const DELAY_MS = 2000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function tryHost(host) {
  // multipleStatements is needed because db/init.sql holds several
  // CREATE TABLE statements in one file. It is enabled only here, in a
  // throwaway connection: leaving it on for the application would widen
  // the damage any SQL injection could do.
  return mysql.createConnection({
    ...credentials,
    host,
    multipleStatements: true,
    connectTimeout: 3000,
  });
}

async function connectWhenReady() {
  console.log(`Trying hosts: ${CANDIDATE_HOSTS.join(', ')}`);
  const lastErrors = new Map();

  for (let round = 1; round <= ROUNDS; round += 1) {
    for (const host of CANDIDATE_HOSTS) {
      try {
        const connection = await tryHost(host);
        console.log(`Database reachable at "${host}" on round ${round}.`);
        return { connection, host };
      } catch (error) {
        lastErrors.set(host, error.message);
      }
    }

    if (round % 5 === 0) {
      console.log(`Waiting for the database... (round ${round}/${ROUNDS})`);
      for (const [host, message] of lastErrors) {
        console.log(`    ${host}: ${message}`);
      }
    }
    await sleep(DELAY_MS);
  }

  // ENOTFOUND on every candidate almost always means no service container was
  // started at all, which is what a shell executor does: it ignores both
  // "image:" and "services:".
  const summary = [...lastErrors]
    .map(([host, message]) => `${host}: ${message}`)
    .join('\n  ');
  throw new Error(`Database unreachable. Last error per host:\n  ${summary}`);
}

async function main() {
  const { connection, host } = await connectWhenReady();

  const schemaPath = join(__dirname, '..', '..', 'db', 'init.sql');
  await connection.query(readFileSync(schemaPath, 'utf8'));

  const [tables] = await connection.query('SHOW TABLES');
  console.log(`Schema loaded: ${tables.length} table(s).`);

  // The job exports this as DB_HOST, so the suite connects where the probe
  // succeeded instead of where the configuration guessed.
  writeFileSync(join(__dirname, '..', '.ci-db-host'), host, 'utf8');

  await connection.end();
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
