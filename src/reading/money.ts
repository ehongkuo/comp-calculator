const CODES =
  "CAD|CDN|AUD|NZD|SGD|HKD|GBP|EUR|INR|MXN|JPY|CHF|SEK|NOK|DKK|ILS|BRL|CNY|PLN|ZAR|KRW|AED|PHP|TWD";
const OTHER_MONEY = new RegExp(
  `\\d[km]? ?(?:${CODES})\\b|\\b(?:${CODES}) ?\\$? ?\\d|\\b(?:in|[Cc]urrency:?|[Cc]urrency is) (?:${CODES})\\b|\\b(?:C|CA|A|AU|NZ|HK|S|MX)\\$|\\((?:${CODES})\\)|[£€¥₹]|\\b(?:Canadian|Australian|New Zealand|Singapore|Hong Kong) (?:dollars?|funds|currency)\\b`,
);
/** The same said in words, or by a kind of pay only another country has. */
const OTHER_WORDS =
  /\b(?:pounds? sterling|sterling|euros?|rupees?|pesos|yen|yuan|renminbi|swiss francs?|kron(?:a|or|er)|zloty|shekels?|local currency)\b|\b(?:equivalent|equal|converts?|works out|comes) (?:to |at )?(?:about |roughly |approximately |around )?(?:USD\b|US ?\$|US dollars)|\b(?:dollars?|amounts?|figures?|funds|currency|salary|sums?)\b[^.;\n]{0,40}\bCanadian\b|\bCanadian (?:\w+ )?(?:dollars?|funds|currency|payroll)\b|\b(?:RRSP|canada pension plan|superannuation|national insurance|provident fund|HMRC)\b/i;
/** Whether it mentions money that isn't US dollars. "$" can then mean either. */
export const hasOtherMoney = (text: string) => OTHER_MONEY.test(text) || OTHER_WORDS.test(text);
export const NOT_US = "It mentions money other than US dollars.";
