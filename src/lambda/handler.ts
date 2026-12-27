
import { Router } from '@aws-lambda-powertools/event-handler/http';
import { Logger } from '@aws-lambda-powertools/logger';
import { getParameter, getParametersByName } from '@aws-lambda-powertools/parameters/ssm';
import type { APIGatewayProxyStructuredResultV2, Context } from 'aws-lambda';
import {
  correlationPaths,
  search
} from '@aws-lambda-powertools/logger/correlationId';

/*
npm install @aws-lambda-powertools/event-handler \
      @aws-lambda-powertools/logger \
      @aws-lambda-powertools/jmespath \
      @aws-lambda-powertools/parameters
*/

import { Pool, Client } from 'pg';

const logger = new Logger({
  correlationIdSearchFn: search,
});
const app = new Router({ logger });

let pool: Pool | undefined;

async function getPool() {
  if (!pool) {

    // the values for PostgreSQL connection parameters from SSM Parameter Store
    const pgUser = await getParameter('/my-portfolio/postgres/pguser');
    const pgPassword = await getParameter('/my-portfolio/postgres/pgpassword');
    const pgHost = await getParameter('/my-portfolio/postgres/pghost');
    const pgPort = await getParameter('/my-portfolio/postgres/pgport');
    const pgDatabase = await getParameter('/my-portfolio/postgres/pgdatabase');

    pool = new Pool({
      user: pgUser,
      password: pgPassword,
      host: pgHost,
      port: parseInt(pgPort || '5432'),
      database: pgDatabase,
      ssl: {
        rejectUnauthorized: false,
      },
    });
  }
  return pool;
}


app.get('/time', async () => {

  try {
    const db = await getPool();
    const result = await db.query('SELECT NOW() as message');
    return ({ 
      statusCode: 200, 
      body: JSON.stringify({ message: result.rows[0].message }) 
    });

  } catch (error) {

    logger.error('Error occurred', { error });
    return { 
      statusCode: 500,
      body: JSON.stringify({ message: "Internal server error" })
    };

  }

});


export const handler = async (event : unknown, context: Context) : Promise<APIGatewayProxyStructuredResultV2> => {
  logger.addContext(context);
  logger.logEventIfEnabled(event);
  return app.resolve(event, context);
}