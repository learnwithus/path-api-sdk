import { defineEventHandler, getQuery, getRequestURL, sendRedirect, setCookie } from "h3";
import { useRuntimeConfig } from "#imports";
import { exchangeLoginCode, LOGIN_CODE_PARAM, TOKEN_STORAGE_KEY } from "@vch-lt/path/server";

// Nitro bundles this file from node_modules without compiling TypeScript, so it can't use type syntax.
export default defineEventHandler(async (event) => {
  const code = getQuery(event)[LOGIN_CODE_PARAM];
  if (typeof code !== "string" || !code) return;

  try {
    setCookie(event, TOKEN_STORAGE_KEY, await exchangeLoginCode(code, useRuntimeConfig(event).public.pathSDK), {
      path: "/",
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      httpOnly: false,
    });
  } catch (error) {
    console.error("[@vch-lt/path] Could not complete the Path login.", error);
  }

  // Redirect so the browser never loads a page whose URL still holds the used code.
  const url = getRequestURL(event);
  url.searchParams.delete(LOGIN_CODE_PARAM);
  // A leading "//" would send the browser to another host.
  return sendRedirect(event, url.pathname.replace(/^\/+/, "/") + url.search);
});
