/* eslint-disable @typescript-eslint/no-require-imports */

require("@next/env").loadEnvConfig(process.cwd());

const {
  CreateTableCommand,
  DescribeTableCommand,
  DynamoDBClient,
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
  <body style="margin:0;padding:40px 16px;background-color:#0a0a0a;color:#f0ede6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
    <div style="max-width:560px;margin:0 auto;padding:40px;background-color:#141414;">
      <div style="text-align:center;padding-bottom:32px;">
        <img src="https://res.cloudinary.com/fkvleidf/image/upload/f_auto/q_auto/fynlop-logo.png" alt="FYNLOP" width="140" style="display:inline-block;width:140px;height:auto;" />
      </div>
      <p style="margin:0 0 8px;color:#c9a84c;font-size:11px;letter-spacing:2px;">STORIES BEYOND REALITY</p>
      <h1 style="margin:0;color:#f0ede6;font-family:Georgia,'Times New Roman',serif;font-size:24px;font-weight:400;">Confirm your email</h1>
      <p style="margin:16px 0;color:#b5b0a7;font-size:15px;line-height:1.6;">Enter this one-time code to verify your FYNLOP account and open your library:</p>
      <div style="margin:24px 0;padding:18px;background-color:#0a0a0a;border:1px solid rgba(201,168,76,0.35);color:#c9a84c;font-family:'Courier New',monospace;font-size:28px;font-weight:700;letter-spacing:8px;text-align:center;">{####}</div>
      <p style="margin:0;color:#6b6762;font-size:13px;line-height:1.6;">If you didn't create a FYNLOP account, you can ignore this email.</p>
      <div style="margin:32px 0 16px;border-top:1px solid rgba(201,168,76,0.2);"></div>
      <p style="margin:0;color:#6b6762;font-size:12px;">© 2025 FYNLOP · Stories Beyond Reality</p>
      <p style="margin:8px 0 0;color:#6b6762;font-size:11px;">You received this email because an account was created using this email address.</p>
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
      EmailSubject: "Your FYNLOP verification code",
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
