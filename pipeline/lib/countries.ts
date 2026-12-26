/** Country names as players type them on start.gg, mapped to ISO codes, and ISO codes mapped to regions. */

export const REGIONS = ['North America', 'South America', 'Europe', 'Asia', 'Africa', 'Oceania'] as const;
export type Region = (typeof REGIONS)[number];

const BY_REGION: Record<Region, string> = {
  'North America':
    'US CA MX GT BZ SV HN NI CR PA CU DO HT JM BS BB TT PR GP MQ LC VC GD AG DM KN AW CW SX BQ KY TC VG VI AI MS BM GL MF BL PM',
  'South America': 'CL AR BR PE CO VE EC BO UY PY GY SR GF FK',
  Europe:
    'GB IE FR DE ES PT IT NL BE LU CH AT DK SE NO FI IS PL CZ SK HU RO BG GR HR SI RS BA ME MK AL XK EE LV LT BY UA MD RU MT CY AD MC SM VA LI FO GI GG JE IM AX',
  Asia:
    'JP KR KP CN TW HK MO MN SG MY ID PH TH VN KH LA MM BN TL IN PK BD LK NP BT MV AF IR IQ SA AE QA KW BH OM YE JO LB SY IL PS TR GE AM AZ KZ UZ TM KG TJ',
  Africa:
    'MA DZ TN LY EG SD SS ET ER DJ SO KE UG TZ RW BI CD CG GA CM NG GH CI SN ML BF NE TD CF GN GW SL LR TG BJ GM MR CV ST GQ AO ZM ZW MW MZ BW NA ZA LS SZ MG MU SC KM RE YT EH SH',
  Oceania: 'AU NZ PG FJ SB VU NC PF WS TO KI TV NR PW FM MH GU MP AS CK NU TK WF NF',
};

const REGION_OF = new Map<string, Region>();
for (const region of REGIONS) for (const code of BY_REGION[region].split(' ')) REGION_OF.set(code, region);

const displayNames = new Intl.DisplayNames(['en'], { type: 'region' });

const normalize = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z]+/g, ' ').trim();

const CODE_BY_NAME = new Map<string, string>();
for (const code of REGION_OF.keys()) CODE_BY_NAME.set(normalize(displayNames.of(code) ?? code), code);
for (const [name, code] of Object.entries({
  usa: 'US', 'united states of america': 'US', england: 'GB', scotland: 'GB', wales: 'GB', 'northern ireland': 'GB', uk: 'GB',
  'great britain': 'GB', 'korea south': 'KR', 'republic of korea': 'KR', korea: 'KR', 'korea republic of': 'KR',
  'russian federation': 'RU', 'czech republic': 'CZ', 'hong kong': 'HK', macau: 'MO', macao: 'MO', turkey: 'TR', turkiye: 'TR',
  'viet nam': 'VN', 'ivory coast': 'CI', 'cote d ivoire': 'CI', holland: 'NL', 'the netherlands': 'NL', palestine: 'PS',
  'state of palestine': 'PS', myanmar: 'MM', 'venezuela bolivarian republic of': 'VE', 'bolivia plurinational state of': 'BO',
  'taiwan province of china': 'TW', 'the bahamas': 'BS', 'u s virgin islands': 'VI', 'reunion': 'RE', 'republic of ireland': 'IE',
  'iran islamic republic of': 'IR', macedonia: 'MK', 'syrian arab republic': 'SY', 'trinidad and tobago': 'TT',
})) CODE_BY_NAME.set(name, code);

/** ISO code for a country name or code, or null when it can't be recognised. */
export function toCountryCode(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^[A-Za-z]{2}$/.test(trimmed) && REGION_OF.has(trimmed.toUpperCase())) return trimmed.toUpperCase();
  return CODE_BY_NAME.get(normalize(trimmed)) ?? null;
}

export function regionOf(code: string | null | undefined): Region | null {
  return code ? (REGION_OF.get(code) ?? null) : null;
}

export function countryName(code: string): string {
  return displayNames.of(code) ?? code;
}

const US_STATES: Record<string, string> = Object.fromEntries(
  ('AL:Alabama AK:Alaska AZ:Arizona AR:Arkansas CA:California CO:Colorado CT:Connecticut DE:Delaware DC:District_of_Columbia ' +
    'FL:Florida GA:Georgia HI:Hawaii ID:Idaho IL:Illinois IN:Indiana IA:Iowa KS:Kansas KY:Kentucky LA:Louisiana ME:Maine ' +
    'MD:Maryland MA:Massachusetts MI:Michigan MN:Minnesota MS:Mississippi MO:Missouri MT:Montana NE:Nebraska NV:Nevada ' +
    'NH:New_Hampshire NJ:New_Jersey NM:New_Mexico NY:New_York NC:North_Carolina ND:North_Dakota OH:Ohio OK:Oklahoma OR:Oregon ' +
    'PA:Pennsylvania RI:Rhode_Island SC:South_Carolina SD:South_Dakota TN:Tennessee TX:Texas UT:Utah VT:Vermont VA:Virginia ' +
    'WA:Washington WV:West_Virginia WI:Wisconsin WY:Wyoming')
    .split(' ')
    .map((pair) => pair.split(':').map((s) => s.replace(/_/g, ' ')) as [string, string]),
);
const CODE_BY_STATE = new Map(Object.entries(US_STATES).map(([code, name]) => [normalize(name), code]));

/** US state code from a code or a name. States are only used for US players. */
export function toStateCode(state: string | null | undefined, country: string | null): string | null {
  if (country !== 'US' || !state) return null;
  const upper = state.trim().toUpperCase();
  if (upper in US_STATES) return upper;
  return CODE_BY_STATE.get(normalize(state)) ?? null;
}

export function stateName(code: string): string {
  return US_STATES[code] ?? code;
}
