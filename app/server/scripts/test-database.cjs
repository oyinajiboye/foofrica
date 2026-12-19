// Integration tests use a disposable local database. No production connection is accepted.
const {spawnSync}=require('node:child_process')
const {readFileSync,readdirSync}=require('node:fs')
const {join}=require('node:path')
const host=process.env.PGHOST||'/private/tmp',port=process.env.PGPORT||'55439',user=process.env.PGUSER||'postgres'
if(!host.startsWith('/')&&!['127.0.0.1','localhost','::1'].includes(host))throw new Error('Database tests require a local PostgreSQL instance')
const executable=process.env.PSQL_BIN||'psql',database=`footfrica_test_${process.pid}`
function sql(db,text){const result=spawnSync(executable,['-X','-h',host,'-p',port,'-U',user,'-d',db,'-v','ON_ERROR_STOP=1','-q'],{input:text,encoding:'utf8',maxBuffer:8*1024*1024});if(result.error)throw result.error;if(result.status!==0)throw new Error(result.stderr||result.stdout);return result.stdout}
try{
 sql('postgres',`CREATE DATABASE ${database}`)
 sql(database,`DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
 DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
 DO $$ BEGIN CREATE ROLE service_role BYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
 CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY);
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS 'SELECT null::uuid';
 CREATE SCHEMA storage;CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`)
 const folder=join(__dirname,'../supabase/migrations')
 for(const filename of readdirSync(folder).filter(f=>f.endsWith('.sql')).sort())sql(database,`BEGIN;\n${readFileSync(join(folder,filename),'utf8')}\nCOMMIT;`)
 process.stdout.write(sql(database,readFileSync(join(__dirname,'../test/mockup-database.sql'),'utf8')))
 console.log('All migrations and database feature assertions passed.')
}finally{sql('postgres',`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`)}
