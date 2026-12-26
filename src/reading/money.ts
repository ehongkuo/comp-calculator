const CODES = "CAD|CDN|AUD|NZD|SGD|HKD|GBP|EUR|INR|MXN|JPY|CHF";
const OTHER_MONEY = new RegExp(
  `\\d[km]? ?(?:${CODES})\\b|\\b(?:${CODES}) ?\\$? ?\\d|\\b(?:in|[Cc]urrency:?|[Cc]urrency is) (?:${CODES})\\b|\\b(?:C|CA|A|AU|NZ|HK|S|MX)\\$|[£€¥₹]|\\b(?:Canadian|Australian|New Zealand|Singapore|Hong Kong) (?:dollars?|funds|currency)\\b`,
);
/** Whether it mentions money that isn't US dollars. "$" can then mean either. */
export const hasOtherMoney = (text: string) => OTHER_MONEY.test(text);
export const NOT_US = "It mentions money other than US dollars.";
