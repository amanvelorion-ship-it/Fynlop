import { cookies } from "next/headers";
import {
  confirmCognitoSignUp,
  getUserFromAccessToken,
  resendCognitoConfirmationCode,
  signInWithCognito,
  signUpWithCognito,
} from "../../../lib/cognito";
import { authCookieName, getAuthenticatedUser } from "../../../lib/auth";
import { getUser, saveUser } from "../../../lib/dynamodb";
import { sendWelcomeEmail } from "../../../lib/ses";
import { enforceApiRateLimit } from "../../../lib/rate-limit";

type AuthBody = {
  action?: unknown;
  email?: unknown;
  password?: unknown;
  code?: unknown;
};

function isEmail(value: unknown): value is string {
  return typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function isCognitoError(error: unknown, name: string): boolean {
  return error instanceof Error && error.name === name;
}

function errorResponse(error: unknown) {
  if (error instanceof Error) {
    if (error.name === "CodeMismatchException") {
      return Response.json({ error: "That code doesn’t match. Check the email and try again." }, { status: 400 });
    }
    if (error.name === "ExpiredCodeException") {
      return Response.json({ error: "That code has expired. Request a new code and try again." }, { status: 400 });
    }
    if (error.name === "LimitExceededException" || error.name === "TooManyRequestsException") {
      return Response.json({ error: "Too many attempts. Wait a few minutes before trying again." }, { status: 429 });
    }
  }
  const message = error instanceof Error ? error.message : "Authentication failed.";
  return Response.json({ error: message }, { status: 400 });
}

export async function GET(request: Request) {
  const rateLimitResponse = await enforceApiRateLimit(request, "auth");
  if (rateLimitResponse) return rateLimitResponse;
  try {
    return Response.json({ user: await getAuthenticatedUser() });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  const rateLimitResponse = await enforceApiRateLimit(request, "auth");
  if (rateLimitResponse) return rateLimitResponse;
  try {
    const body: AuthBody = await request.json();
    if (!isEmail(body.email)) {
      return Response.json({ error: "Enter a valid email address." }, { status: 400 });
    }

    const email = body.email.trim().toLowerCase();
    if (body.action === "confirm") {
      if (typeof body.code !== "string" || !/^\d{6}$/.test(body.code.trim())) {
        return Response.json({ error: "Enter the 6-digit verification code from your email." }, { status: 400 });
      }
      try {
        await confirmCognitoSignUp(email, body.code.trim());
      } catch (error) {
        if (isCognitoError(error, "NotAuthorizedException")) {
          return Response.json({ error: "This account may already be verified. Try signing in or request a fresh code." }, { status: 409 });
        }
        throw error;
      }
      try {
        await sendWelcomeEmail(email);
      } catch (error) {
        console.error("Could not send welcome email:", error);
      }
      return Response.json({ confirmed: true });
    }

    if (body.action === "resend") {
      await resendCognitoConfirmationCode(email);
      return Response.json({ confirmationRequired: true });
    }

    if (typeof body.password !== "string" || body.password.length < 8) {
      return Response.json({ error: "Your password must be at least 8 characters." }, { status: 400 });
    }

    if (body.action === "sign-up") {
      let signup;
      try {
        signup = await signUpWithCognito(email, body.password);
      } catch (error) {
        if (!isCognitoError(error, "UsernameExistsException")) throw error;
        try {
          await resendCognitoConfirmationCode(email);
        } catch (resendError) {
          if (isCognitoError(resendError, "NotAuthorizedException")) {
            return Response.json(
              { error: "This account is already verified. Sign in instead." },
              { status: 409 },
            );
          }
          throw resendError;
        }
        return Response.json({ confirmationRequired: true });
      }
      if (!signup.confirmed) {
        return Response.json({ confirmationRequired: true });
      }
    } else if (body.action !== "sign-in") {
      return Response.json({ error: "Choose sign in or create an account." }, { status: 400 });
    }

    let session;
    try {
      session = await signInWithCognito(email, body.password);
    } catch (error) {
      if (body.action === "sign-in" && isCognitoError(error, "UserNotConfirmedException")) {
        return Response.json({ confirmationRequired: true });
      }
      throw error;
    }
    const user = await getUserFromAccessToken(session.accessToken);
    if (!user) {
      throw new Error("Cognito could not verify the new session.");
    }

    const existing = await getUser(user.id);
    await saveUser({
      ...existing,
      ...user,
      created_at: existing?.created_at ?? new Date().toISOString(),
      blocked: existing?.blocked ?? false,
    });

    if (body.action === "sign-up") {
      try {
        await sendWelcomeEmail(user.email);
      } catch (error) {
        console.error("Could not send welcome email:", error);
      }
    }

    const cookieStore = await cookies();
    cookieStore.set(authCookieName, session.accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      maxAge: session.expiresIn,
    });
    return Response.json({ user });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: Request) {
  const rateLimitResponse = await enforceApiRateLimit(request, "auth");
  if (rateLimitResponse) return rateLimitResponse;
  const cookieStore = await cookies();
  cookieStore.delete(authCookieName);
  return Response.json({ signedOut: true });
}
