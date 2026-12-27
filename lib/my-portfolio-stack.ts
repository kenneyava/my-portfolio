import * as cdk from 'aws-cdk-lib/core';
import { Construct } from 'constructs';
// import * as sqs from 'aws-cdk-lib/aws-sqs';
// For typescript, you need the following 2 installs and 3 imports
// npm install -D @types/aws-lambda
// npm install esbuild
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as nodejs from 'aws-cdk-lib/aws-lambda-nodejs';
import * as path from 'path';
// end typescript


// API Gateway v2 imports
import { HttpLambdaIntegration, HttpUrlIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';

// Cognito imports for API Gateway v2
import * as cognito from 'aws-cdk-lib/aws-cognito';
import { HttpUserPoolAuthorizer } from 'aws-cdk-lib/aws-apigatewayv2-authorizers';

// IAM and SSM imports
import * as iam from 'aws-cdk-lib/aws-iam';
import * as ssm from 'aws-cdk-lib/aws-ssm';


export class MyPortfolioStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);
    
    // PostgreSQL connection parameters from SSM Parameter Store
    //const pgUser = ssm.StringParameter.valueFromLookup(this, '/my-portfolio/postgres/pguser');

    // Lambda
    // typescript changes
    const myFunction = new nodejs.NodejsFunction(this, 'MyFunction', {
      //const myFunction = new lambda.Function(this, 'MyFunction', {
      runtime: lambda.Runtime.NODEJS_26_X,
      entry: path.join(__dirname, '../src/lambda/handler.ts'),
      handler: 'handler',
      timeout: cdk.Duration.seconds(15),
      /* other stuff I can use
      memorySize: 256,
      bundling: {
        format: OutputFormat.ESM,
        minify: true,
        sourceMap: true, // Enables readable TypeScript stack traces in CloudWatch
        externalModules: ['@aws-sdk/*'], // Use runtime-provided SDK v3
      },
      environment: {
        NODE_OPTIONS: '--enable-source-maps',
        PGUSER: pgUser,
        PGPASSWORD: pgPassword,
      },
      */
    });

    // Also, Lmabda is going to read parms from SSM Parameter Store at runtime
    // Grant Lambda function permission to read SSM parameters
    myFunction.addToRolePolicy(new iam.PolicyStatement({
      actions: ['ssm:GetParameter', 'ssm:GetParameters','ssm:GetParametersByPath'],
      resources: [`arn:aws:ssm:${this.region}:${this.account}:parameter/my-portfolio/postgres/*`,],
    }));

    // Cloudformation output which is the above function
    new cdk.CfnOutput(this, 'FunctionUrl', {
      value: myFunction.functionName,
      description: 'The name of the Lambda function',
    });


    // API Gateway v2
    const myFunctionDefaultIntegration = new HttpLambdaIntegration('MyFunctionDefaultIntegration', myFunction);

    // Cognito User Pool for API Gateway v2
    // lookup Cognito User Pool name and ID from SSM Parameter Store
    const cognitoUserPoolName = ssm.StringParameter.valueFromLookup(this, '/my-portfolio/cognitouserpoolname');
    const cognitoUserPoolId = ssm.StringParameter.valueFromLookup(this, '/my-portfolio/cognitouserpoolid');
    const userPool = cognito.UserPool.fromUserPoolId(this, cognitoUserPoolName, cognitoUserPoolId);

    // Match exact IdP name in Cognito, lookup from SSM Parameter Store
    const cognitoUserPoolClientIdentityProvider = ssm.StringParameter.valueFromLookup(this, '/my-portfolio/cognitouserpoolclientidentityprovider');  
    const userPoolClient = userPool.addClient('my-portfolio-app-client', {
      generateSecret: false,
      authFlows: {
        userPassword: true,
        userSrp: true,
      },
      supportedIdentityProviders: [
        cognito.UserPoolClientIdentityProvider.custom(cognitoUserPoolClientIdentityProvider), 
      ],
      oAuth: {
        flows: { authorizationCodeGrant: true },
        scopes: [
          cognito.OAuthScope.OPENID,
          cognito.OAuthScope.EMAIL,
          cognito.OAuthScope.PROFILE,
        ],
        callbackUrls: ['http://localhost:3000/callback'], // Required for Entra redirect flow
      },      
    });

    const authorizer = new HttpUserPoolAuthorizer('HttpUserPoolAuthorizer', userPool, {
      userPoolClients: [userPoolClient]
    });

    const httpApi = new apigwv2.HttpApi(this, 'HttpApi', {
      apiName: 'PowertoolsRouterApi',
      defaultAuthorizer: authorizer,
      corsPreflight: {
        allowOrigins: ['http://localhost:3000', 'http://localhost:5173'],
        allowMethods: [apigwv2.CorsHttpMethod.ANY],
        allowHeaders: ['Content-Type', 'Authorization'],
        maxAge: cdk.Duration.days(10),
      },
      /*
      corsPreflight: {
        allowHeaders: ['Authorization'],
        allowMethods: [
          apigwv2.CorsHttpMethod.GET,
          apigwv2.CorsHttpMethod.HEAD,
          apigwv2.CorsHttpMethod.OPTIONS,
          apigwv2.CorsHttpMethod.POST,
        ],
        allowOrigins: ['*'],
        maxAge: cdk.Duration.days(10),
      }, 
      */
    });
    httpApi.addRoutes({
      path: '/{proxy+}',
      methods: [apigwv2.HttpMethod.ANY],
      integration: myFunctionDefaultIntegration,
      authorizer,
    });
    httpApi.addRoutes({
      path: '/',
      methods: [apigwv2.HttpMethod.POST],
      integration: myFunctionDefaultIntegration,
      authorizer,
    });

  }
}
