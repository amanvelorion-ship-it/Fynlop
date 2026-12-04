/* eslint-disable @typescript-eslint/no-require-imports */

require("@next/env").loadEnvConfig(process.cwd());

const {
  CreateTableCommand,
  DescribeTableCommand,
  DescribeTimeToLiveCommand,
  DynamoDBClient,
  UpdateTimeToLiveCommand,
  waitUntilTableExists,
} = require("@aws-sdk/client-dynamodb");
const {
  CognitoIdentityProviderClient,
  CreateUserPoolClientCommand,
  CreateUserPoolCommand,
  DescribeUserPoolCommand,
  ListUserPoolClientsCommand,
  ListUserPoolsCommand,
  UpdateUserPoolCommand,
} = require("@aws-sdk/client-cognito-identity-provider");
const {
  GetBucketPolicyCommand,
  PutBucketCorsCommand,
  PutBucketPolicyCommand,
  PutPublicAccessBlockCommand,
  S3Client,
  CreateBucketCommand,
} = require("@aws-sdk/client-s3");
const {
  GetIdentityVerificationAttributesCommand,
  SESClient,
  VerifyEmailIdentityCommand,
} = require("@aws-sdk/client-ses");

const region = "us-east-1";
const bucketName = "fynlop-store-files";
const poolName = "fynlop-users-pool";
const clientName = "fynlop-web-client";
const sesEmail = process.env.AWS_SES_FROM_EMAIL || "aman.velorion@gmail.com";

const dynamo = new DynamoDBClient({ region });
const s3 = new S3Client({ region });
const cognito = new CognitoIdentityProviderClient({ region });
const ses = new SESClient({ region });

const verificationEmailTemplate = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>@media only screen and (max-width:600px) { .otp-card { padding:24px 18px !important; } }</style>
  </head>
  <body style="margin:0;padding:0;background-color:#08070d;color:#f5f5f7;font-family:Inter,Arial,sans-serif;">
    <div style="width:100%;padding:32px 12px;background-color:#08070d;">
    <div class="otp-card" style="max-width:560px;margin:0 auto;padding:36px 32px;background-color:#171321;border:1px solid rgba(168,85,247,0.28);">
      <div style="text-align:center;padding-bottom:28px;">
        <a href="https://www.fynlop.com" style="display:inline-block;text-decoration:none;"><img src="https://www.fynlop.com/fynlop-logo.png" alt="FYNLOP" width="145" style="display:block;width:145px;max-width:100%;height:auto;border:0;" /></a>
      </div>
      <p style="margin:0 0 8px;color:#ffd21a;font-size:10px;font-weight:700;letter-spacing:2px;">ACCOUNT VERIFICATION</p>
      <h1 style="margin:0;color:#f5f5f7;font-family:'Bebas Neue',Impact,Arial,sans-serif;font-size:34px;font-weight:400;">Verify your account</h1>
      <p style="margin:14px 0;color:#a9a5b5;font-size:14px;line-height:1.7;">Enter this one-time code to verify your FYNLOP account:</p>
      <div style="margin:24px 0;padding:20px 12px;background-color:#08070d;border:1px solid rgba(255,210,26,0.5);color:#ffd21a;font-family:'Courier New',monospace;font-size:32px;font-weight:700;letter-spacing:8px;text-align:center;">{####}</div>
      <p style="margin:0;color:#a9a5b5;font-size:13px;line-height:1.6;">This code expires in 24 hours. If you didn't create a FYNLOP account, you can ignore this email.</p>
      <div style="margin:30px 0 16px;border-top:1px solid rgba(168,85,247,0.28);"></div>
      <p style="margin:0;color:#a9a5b5;font-size:11px;line-height:1.7;text-align:center;">FYNLOP · Stories Beyond Reality<br />For help or to unsubscribe from optional updates, email <a href="mailto:${sesEmail}?subject=Unsubscribe" style="color:#ffd21a;">${sesEmail}</a>.</p>
    </div>
    </div>
  </body>
</html>`;

async function ensureTable(tableName) {
  let created = false;
  try {
    await dynamo.send(new DescribeTableCommand({ TableName: tableName }));
  } catch (error) {
    if (error.name !== "ResourceNotFoundException") throw error;
    await dynamo.send(
      new CreateTableCommand({
        TableName: tableName,
        AttributeDefinitions: [
          { AttributeName: "PK", AttributeType: "S" },
          { AttributeName: "SK", AttributeType: "S" },
        ],
        KeySchema: [
          { AttributeName: "PK", KeyType: "HASH" },
          { AttributeName: "SK", KeyType: "RANGE" },
        ],
        BillingMode: "PAY_PER_REQUEST",
      }),
    );
    created = true;
  }
  await waitUntilTableExists(
    { client: dynamo, maxWaitTime: 120 },
    { TableName: tableName },
  );
  console.log(`✅ Table ${created ? "ready" : "already exists"}: ${tableName}`);
}

async function ensureSettingsTtl() {
  const result = await dynamo.send(new DescribeTimeToLiveCommand({ TableName: "fynlop-settings" }));
  const ttl = result.TimeToLiveDescription;
  if (ttl?.AttributeName === "ttl" && (ttl.TimeToLiveStatus === "ENABLED" || ttl.TimeToLiveStatus === "ENABLING")) {
    return;
  }
  if (ttl?.TimeToLiveStatus === "DISABLING" || (ttl?.TimeToLiveStatus === "ENABLED" && ttl.AttributeName !== "ttl")) {
    throw new Error("The settings table already has a conflicting TTL configuration.");
  }
  await dynamo.send(new UpdateTimeToLiveCommand({
    TableName: "fynlop-settings",
    TimeToLiveSpecification: { AttributeName: "ttl", Enabled: true },
  }));
  console.log("✅ Rate-limit record cleanup enabled on the settings table");
}

async function ensureBucket() {
  try {
    await s3.send(new CreateBucketCommand({ Bucket: bucketName }));
    console.log(`✅ S3 bucket created: ${bucketName}`);
  } catch (error) {
    if (error.name !== "BucketAlreadyOwnedByYou") throw error;
    console.log(`✅ S3 bucket already exists: ${bucketName}`);
  }

  await s3.send(
    new PutPublicAccessBlockCommand({
      Bucket: bucketName,
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: false,
        IgnorePublicAcls: false,
        BlockPublicPolicy: false,
        RestrictPublicBuckets: false,
      },
    }),
  );

  await s3.send(
    new PutBucketCorsCommand({
      Bucket: bucketName,
      CORSConfiguration: {
        CORSRules: [
          {
            AllowedHeaders: ["*"],
            AllowedMethods: ["PUT"],
            AllowedOrigins: ["*"],
            ExposeHeaders: ["ETag"],
            MaxAgeSeconds: 3600,
          },
        ],
      },
    }),
  );
  console.log("✅ S3 CORS configured for signed browser uploads");

  let policy = { Version: "2012-10-17", Statement: [] };
  try {
    const existing = await s3.send(new GetBucketPolicyCommand({ Bucket: bucketName }));
    policy = JSON.parse(existing.Policy);
  } catch (error) {
    if (error.name !== "NoSuchBucketPolicy") throw error;
  }

  policy.Statement = (policy.Statement || []).filter(
    (statement) => statement.Sid !== "FynlopPublicAssets",
  );
  policy.Statement.push({
    Sid: "FynlopPublicAssets",
    Effect: "Allow",
    Principal: "*",
    Action: "s3:GetObject",
    Resource: [
      `arn:aws:s3:::${bucketName}/covers/*`,
      `arn:aws:s3:::${bucketName}/previews/*`,
      `arn:aws:s3:::${bucketName}/logos/*`,
    ],
  });
  await s3.send(
    new PutBucketPolicyCommand({
      Bucket: bucketName,
      Policy: JSON.stringify(policy),
    }),
  );
  console.log("✅ S3 policy configured for public covers, previews, and logos");
}

async function ensureSesSender() {
  const result = await ses.send(
    new GetIdentityVerificationAttributesCommand({ Identities: [sesEmail] }),
  );
  if (result.VerificationAttributes?.[sesEmail]?.VerificationStatus === "Success") {
    console.log(`✅ SES sender is verified: ${sesEmail}`);
    return true;
  }

  await ses.send(new VerifyEmailIdentityCommand({ EmailAddress: sesEmail }));
  console.log(`✅ SES verification requested for ${sesEmail}`);
  return false;
}

async function ensureCognito(sesSenderVerified) {
  const pools = [];
  let nextToken;
  do {
    const result = await cognito.send(
      new ListUserPoolsCommand({ MaxResults: 60, NextToken: nextToken }),
    );
    pools.push(...(result.UserPools || []));
    nextToken = result.NextToken;
  } while (nextToken);

  let pool = pools.find((item) => item.Name === poolName);
  if (!pool) {
    const result = await cognito.send(
      new CreateUserPoolCommand({
        PoolName: poolName,
        Policies: {
          PasswordPolicy: {
            MinimumLength: 8,
            RequireUppercase: false,
            RequireLowercase: false,
            RequireNumbers: false,
            RequireSymbols: false,
          },
        },
        AutoVerifiedAttributes: ["email"],
        UsernameAttributes: ["email"],
      }),
    );
    pool = result.UserPool;
  }
  if (!pool?.Id) throw new Error("Could not resolve the Cognito user pool ID.");

  if (sesSenderVerified) {
    await configureCognitoEmail(pool.Id);
  } else {
    console.warn("⚠️ Verify the SES sender, then rerun setup to enable branded Cognito verification emails.");
  }

  const clients = await cognito.send(
    new ListUserPoolClientsCommand({
      UserPoolId: pool.Id,
      MaxResults: 60,
    }),
  );
  let client = clients.UserPoolClients?.find((item) => item.ClientName === clientName);
  if (!client) {
    const result = await cognito.send(
      new CreateUserPoolClientCommand({
        UserPoolId: pool.Id,
        ClientName: clientName,
        GenerateSecret: false,
        ExplicitAuthFlows: [
          "ALLOW_USER_PASSWORD_AUTH",
          "ALLOW_REFRESH_TOKEN_AUTH",
          "ALLOW_USER_SRP_AUTH",
        ],
      }),
    );
    client = result.UserPoolClient;
  }
  if (!client?.ClientId) throw new Error("Could not resolve the Cognito app client ID.");

  console.log(`✅ Cognito Pool: ${pool.Id}`);
  console.log(`✅ Cognito Client: ${client.ClientId}`);
  return { poolId: pool.Id, clientId: client.ClientId };
}

async function configureCognitoEmail(poolId) {
  const result = await cognito.send(new DescribeUserPoolCommand({ UserPoolId: poolId }));
  const pool = result.UserPool;
  if (!pool?.Arn || !pool.Name) {
    throw new Error("Could not read the Cognito user pool settings for email configuration.");
  }

  const [, partition, service, poolRegion, accountId] = pool.Arn.split(":");
  if (service !== "cognito-idp" || !poolRegion || !accountId) {
    throw new Error("Could not determine the account and region for the Cognito user pool.");
  }
  const sourceArn = `arn:${partition}:ses:${poolRegion}:${accountId}:identity/${sesEmail}`;

  await cognito.send(new UpdateUserPoolCommand({
    UserPoolId: poolId,
    PoolName: pool.Name,
    Policies: pool.Policies,
    DeletionProtection: pool.DeletionProtection,
    LambdaConfig: pool.LambdaConfig,
    AutoVerifiedAttributes: pool.AutoVerifiedAttributes,
    VerificationMessageTemplate: {
      DefaultEmailOption: "CONFIRM_WITH_CODE",
      EmailMessage: verificationEmailTemplate,
        EmailSubject: "Verify your account - OTP inside",
    },
    SmsAuthenticationMessage: pool.SmsAuthenticationMessage,
    UserAttributeUpdateSettings: pool.UserAttributeUpdateSettings,
    MfaConfiguration: pool.MfaConfiguration,
    DeviceConfiguration: pool.DeviceConfiguration,
    EmailConfiguration: {
      ...pool.EmailConfiguration,
      EmailSendingAccount: "DEVELOPER",
      SourceArn: sourceArn,
      From: `FYNLOP <${sesEmail}>`,
      ReplyToEmailAddress: sesEmail,
    },
    SmsConfiguration: pool.SmsConfiguration,
    UserPoolTags: pool.UserPoolTags,
    AdminCreateUserConfig: pool.AdminCreateUserConfig,
    UserPoolAddOns: pool.UserPoolAddOns,
    DcrConfiguration: pool.DcrConfiguration,
    AccountRecoverySetting: pool.AccountRecoverySetting,
    UserPoolTier: pool.UserPoolTier,
    KeyConfiguration: pool.KeyConfiguration,
    IssuerConfiguration: pool.IssuerConfiguration,
    AcrConfiguration: pool.AcrConfiguration,
  }));
  console.log("✅ Cognito verification emails configured with the FYNLOP SES template");
}

async function setup() {
  console.log("🚀 Setting up FYNLOP AWS...");

  for (const tableName of [
    "fynlop-products",
    "fynlop-orders",
    "fynlop-users",
    "fynlop-settings",
  ]) {
    await ensureTable(tableName);
  }
  await ensureSettingsTtl();

  await ensureBucket();
  const sesSenderVerified = await ensureSesSender();
  const { poolId, clientId } = await ensureCognito(sesSenderVerified);

  console.log("\nAdd or update these values in .env.local:");
  console.log(`AWS_REGION=${region}`);
  console.log(`AWS_COGNITO_USER_POOL_ID=${poolId}`);
  console.log(`AWS_COGNITO_CLIENT_ID=${clientId}`);
  console.log(`AWS_S3_BUCKET=${bucketName}`);
  console.log("DYNAMODB_PRODUCTS_TABLE=fynlop-products");
  console.log("DYNAMODB_ORDERS_TABLE=fynlop-orders");
  console.log("DYNAMODB_USERS_TABLE=fynlop-users");
  console.log("DYNAMODB_SETTINGS_TABLE=fynlop-settings");
}

setup().catch((error) => {
  console.error("AWS setup failed:", error);
  process.exitCode = 1;
});
