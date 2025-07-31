import { Stack, StackProps, Duration, CfnOutput } from 'aws-cdk-lib';
import * as cdk from 'aws-cdk-lib';
import { Construct } from 'constructs';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as path from 'path';

export class LambdaSqsEDACdkNodejsStack extends Stack {
  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    const environment = this.node.tryGetContext('environment') || 'development';
    const serviceName = this.node.tryGetContext('serviceName') || 'LambdaSqsEDACdkNodejsStack';
    const nrLicenseKey = this.node.tryGetContext('nrLicenseKey') || 'MISSING_LICENSE_KEY';
    const nrAccountID = this.node.tryGetContext('nrAccountID') || 'MISSING_ACCOUNT_ID';
    const nrLayerArn = this.node.tryGetContext('adotLayerVersion') || 'arn:aws:lambda:us-east-1:451483290750:layer:NewRelicNodeJS22X:22';
    let NRLayer = lambda.LayerVersion.fromLayerVersionArn(
        this,
        'NRLayer',
        nrLayerArn
      )
    // 1. Create an SQS Queue
    // This queue will receive messages from our Lambda function.
    const EDASqsQueue = new sqs.Queue(this, 'EDASqsQueue', {
      queueName: 'EDADemoQueueNodeJS',
      visibilityTimeout: Duration.seconds(300), // 5 minutes
      // Enable dead-letter queue for robustness (optional, but good practice)
      deadLetterQueue: {
        maxReceiveCount: 3,
        queue: new sqs.Queue(this, 'EDASqsQueueDLQ', {
          queueName: 'EDADemoQueueNodeJSDLQ',
        }),
      },
    });

    // 2. Create an IAM Role for the Lambda Function
    // This role grants the Lambda function necessary permissions.
    const lambdaRole = new iam.Role(this, 'MessageProducerLambdaRole', {
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      managedPolicies: [
        // Basic execution permissions for Lambda (logging to CloudWatch)
        iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/AWSLambdaBasicExecutionRole'),
        // X-Ray write access for EDA
        iam.ManagedPolicy.fromAwsManagedPolicyName('AWSXRayDaemonWriteAccess'),
      ],
    });

    // Grant the Lambda role permission to send messages to the SQS queue
    EDASqsQueue.grantSendMessages(lambdaRole);

    // 3. Create the Lambda Function
    // This function will send messages to SQS and is configured for X-Ray EDA.
    const messageProducerLambda = new lambda.Function(this, 'MessageProducerLambda', {
      runtime: lambda.Runtime.NODEJS_22_X, // Choose a supported Node.js runtime
      handler: "newrelic-lambda-wrapper.handler",           // File: index.js, Function: handler
      code: lambda.Code.fromAsset(path.join(__dirname, '../lambda')), // Code is in the 'lambda' directory
      role: lambdaRole,                   // Assign the created IAM role
      memorySize: 256,
      timeout: cdk.Duration.seconds(30),
      architecture: lambda.Architecture.X86_64,
      environment: {
        SQS_QUEUE_URL: EDASqsQueue.queueUrl, // Pass SQS queue URL as env var
        ENVIRONMENT: environment,
        SERVICE_NAME: serviceName,
        NEW_RELIC_ACCOUNT_ID: nrAccountID,
        NEW_RELIC_LAMBDA_HANDLER: 'index.handler',
        NEW_RELIC_LICENSE_KEY: nrLicenseKey,
        NEW_RELIC_EXTENSION_LOG_LEVEL: "DEBUG",
        NEW_RELIC_EXTENSION_SEND_EXTENSION_LOGS: "true",
        NEW_RELIC_EXTENSION_SEND_FUNCTION_LOGS: "true",
        NEW_RELIC_EXTENSION_LOGS_ENABLED: "true",
        NEW_RELIC_COLLECT_TRACE_ID: "true",
        NEW_RELIC_DISTRIBUTED_TRACING_ENABLED: "true",
      },
      // Crucially, enable X-Ray EDA for the Lambda function
      tracing: lambda.Tracing.ACTIVE,
      layers: [NRLayer],
    });

    // 4. Create the Lambda Function that is triggered by SQS and logs the message
    const sqsConsumerLambda = new lambda.Function(this, 'SqsConsumerLambda', {
      runtime: lambda.Runtime.NODEJS_22_X,
      handler: "newrelic-lambda-wrapper.handler",
      code: lambda.Code.fromAsset(path.join(__dirname, '../lambda-consumer')), // assumes code in 'lambda-consumer' directory
      memorySize: 256,
      timeout: cdk.Duration.seconds(30),
      architecture: lambda.Architecture.X86_64,
      environment: {
        ENVIRONMENT: environment,
        SERVICE_NAME: serviceName,
        NEW_RELIC_ACCOUNT_ID: nrAccountID,
        NEW_RELIC_LAMBDA_HANDLER: 'index.handler',
        NEW_RELIC_LICENSE_KEY: nrLicenseKey,
        NEW_RELIC_EXTENSION_LOG_LEVEL: "DEBUG",
        NEW_RELIC_EXTENSION_SEND_EXTENSION_LOGS: "true",
        NEW_RELIC_EXTENSION_SEND_FUNCTION_LOGS: "true",
        NEW_RELIC_EXTENSION_LOGS_ENABLED: "true",
        NEW_RELIC_COLLECT_TRACE_ID: "true",
        NEW_RELIC_DISTRIBUTED_TRACING_ENABLED: "true",
      },
      role: lambdaRole,
      tracing: lambda.Tracing.ACTIVE,
      layers: [NRLayer],
    });

    // Grant the consumer Lambda permissions to read messages from the SQS queue
    EDASqsQueue.grantConsumeMessages(sqsConsumerLambda);
    
    // Add event source mapping using the events property
    const eventSource = new lambda.EventSourceMapping(this, 'EDASqsQueueEventSource', {
      eventSourceArn: EDASqsQueue.queueArn,
      target: sqsConsumerLambda,
      batchSize: 1, // process one message at a time
      enabled: true,
    });

    cdk.Tags.of(messageProducerLambda).add('Environment', environment);
    cdk.Tags.of(messageProducerLambda).add('ServiceName', serviceName);
    cdk.Tags.of(EDASqsQueue).add('Environment', environment);
    cdk.Tags.of(EDASqsQueue).add('ServiceName', serviceName);
    cdk.Tags.of(sqsConsumerLambda).add('Environment', environment);
    cdk.Tags.of(sqsConsumerLambda).add('ServiceName', serviceName);

    // Output the SQS Queue URL for easy access
    new CfnOutput(this, 'SQSQueueUrl', {
      value: EDASqsQueue.queueUrl,
    });
    new CfnOutput(this, 'LambdaFunctionName', {
      value: messageProducerLambda.functionName,
    });
    new CfnOutput(this, 'SqsConsumerLambdaFunctionName', {
      value: sqsConsumerLambda.functionName,
    });
  }
}