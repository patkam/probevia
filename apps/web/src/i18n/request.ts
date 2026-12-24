import { isLanguage } from "@probevia/ui";
import { getRequestConfig } from "next-intl/server";
import { messagesOf } from "../messages";

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = isLanguage(requested) ? requested : "th";
  return { locale, messages: messagesOf(locale) };
});
