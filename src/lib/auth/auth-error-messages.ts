export const registrationRestrictedMessage =
  "Registration is restricted. Contact the administrator to request access.";

export const accountBlockedMessage =
  "Your account is blocked. Contact the administrator.";

export const accessExpiredMessage =
  "Your access has expired. Contact the administrator to renew access.";

export type AuthErrorNotice = {
  title: string;
  message: string;
};

export function getOAuthAuthErrorNotice(
  code: string | null,
  message?: string | null,
): AuthErrorNotice {
  let notice: AuthErrorNotice;

  switch (code?.toUpperCase()) {
    case "REGISTRATION_RESTRICTED":
      notice = {
        title: "Registration restricted",
        message: registrationRestrictedMessage,
      };
      break;
    case "ACCOUNT_BLOCKED":
      notice = {
        title: "Account access restricted",
        message: accountBlockedMessage,
      };
      break;
    case "ACCESS_EXPIRED":
      notice = {
        title: "Account access restricted",
        message: accessExpiredMessage,
      };
      break;
    case "ACCESS_RESTRICTED":
      notice = {
        title: "Account access restricted",
        message:
          "Access to the platform is restricted. Contact the administrator.",
      };
      break;
    default:
      notice = {
        title: "Sign-in failed",
        message: "We couldn't complete Google sign-in. Please try again.",
      };
  }

  const backendMessage = message?.trim();
  return backendMessage ? { ...notice, message: backendMessage } : notice;
}
