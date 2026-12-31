import type { H3Event } from "h3";
import { fetchNeonAuthJson, getNeonAuthSession } from "./auth";

export async function requireAuthSession(event: H3Event) {
  const data = await getNeonAuthSession(event);

  if (!data.user || !data.session) {
    throw createError({
      statusCode: 401,
      statusMessage: "Unauthorized",
    });
  }

  return {
    user: data.user,
    session: data.session,
  };
}

interface LinkedAccount {
  id: string;
  providerId: string;
  accountId: string;
}

export async function requireGitHubAccessToken(event: H3Event): Promise<{
  userId: string;
  accessToken: string;
}> {
  const { user } = await requireAuthSession(event);

  const accounts = await fetchNeonAuthJson<LinkedAccount[]>(event, "list-accounts", {
    method: "GET",
  });

  const githubAccount = accounts?.find((account) => account.providerId === "github");

  if (!githubAccount) {
    throw createError({
      statusCode: 401,
      statusMessage: "GitHub account not linked. Sign in with GitHub to sync your stars.",
    });
  }

  const tokenData = await fetchNeonAuthJson<{ accessToken?: string }>(
    event,
    "get-access-token",
    {
      method: "POST",
      body: {
        accountId: githubAccount.id,
      },
    },
  );

  if (!tokenData?.accessToken) {
    throw createError({
      statusCode: 401,
      statusMessage: "GitHub access token unavailable. Please reconnect GitHub.",
    });
  }

  return {
    userId: user.id,
    accessToken: tokenData.accessToken,
  };
}
