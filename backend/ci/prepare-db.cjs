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

const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const mysql = require('mysql2/promise');

const config = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'admin',
  password: process.env.DB_PASSWORD || 'admin_password',
  database: process.env.DB_NAME || 'lostandfound',
};

const ATTEMPTS = 60;
const DELAY_MS = 1000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function connectWhenReady() {
  let lastError;

  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    try {
      // multipleStatements is needed because db/init.sql holds several
      // CREATE TABLE statements in one file. It is enabled only here, in a
      // throwaway connection: leaving it on for the application would widen
      // the damage any SQL injection could do.
      const connection = await mysql.createConnection({
        ...config,
        multipleStatements: true,
      });
      console.log(`Database reachable after ${attempt} attempt(s).`);
      return connection;
    } catch (error) {
      lastError = error;
      if (attempt % 5 === 0) {
        console.log(`Waiting for the database... (${attempt}/${ATTEMPTS})`);
      }
      await sleep(DELAY_MS);
    }
  }

  throw new Error(
    `Database unreachable after ${ATTEMPTS} attempts: ${lastError.message}`,
  );
}

async function main() {
  const connection = await connectWhenReady();

  const schemaPath = join(__dirname, '..', '..', 'db', 'init.sql');
  await connection.query(readFileSync(schemaPath, 'utf8'));

  const [tables] = await connection.query('SHOW TABLES');
  console.log(`Schema loaded: ${tables.length} table(s).`);

  await connection.end();
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
