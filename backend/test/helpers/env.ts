// Loaded through jest-e2e.json "setupFiles", which Jest runs before it loads
// any test file. That ordering is the whole point: ES imports are hoisted, so
// assigning process.env at the top of a helper module would happen after
// AppModule has already been imported, and AuthModule refuses to be created
// without JWT_SECRET.
//
// Every value is a default: a real one from the CI job's variables wins.
process.env.DB_HOST ??= '127.0.0.1';
process.env.DB_PORT ??= '3306';
process.env.DB_USER ??= 'admin';
process.env.DB_PASSWORD ??= 'admin_password';
process.env.DB_NAME ??= 'lostandfound';

// Any value works: the tests only need signing and verifying to agree.
process.env.JWT_SECRET ??= 'test_only_secret';
