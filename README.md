# EDA with AWS Lambda and SQS Integration
This project demonstrates Event-Driven Architecture (EDA) patterns using AWS Lambda and SQS, with New Relic observability through Lambda layers.

## Project Overview

This CDK application deploys:

* An SQS queue with Dead Letter Queue (DLQ) for failed message handling
* Lambda functions that both send to and process messages from the queue
* New Relic monitoring via the Node.js Lambda layer

### Architecture
This project demonstrates two common EDA patterns:

- **Lambda to SQS**: Lambda functions publishing events to SQS queues
- **SQS to Lambda**: SQS queues triggering Lambda functions for processing

## Prerequisites
- [AWS CLI](https://aws.amazon.com/cli/) configured with appropriate permissions
- [Node.js](https://nodejs.org/) (v14 or later)
- [AWS CDK](https://aws.amazon.com/cdk/) installed
- A [New Relic](https://one.newrelic.com) account with license key

## Deployment instructions
1. Install dependencies
```
npm install
```

2. Configure your AWS CLI
3. Bootstrap CDK (if not already done)
```
cdk bootstrap
```
4. Review the deployment plan
```
cdk diff
```
5. Deploy the stack
```
 cdk deploy --context nrLicenseKey=<YOUR NEW RELIC LICENSE KEY> --context nrAccountID=<YOUR NEW RELIC ACCOUNT ID>
```
6. Invoke the Lambda function
```
aws lambda invoke --function-name <LambdaFunctionName> --payload '{}' response.json
```
7. Check the telemetry data in your New Relic account

## Cleanup
To remove all the deployed resources
```
cdk destroy
```