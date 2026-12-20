export interface ParsedOrderDetails {
  name: string | null;
  phone: string | null;
  address: string | null;
  zoneHint: 'inside_dhaka' | 'outside_dhaka' | null;
}

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

/** Convert Bangla numerals (০-৯) to ASCII digits (0-9). */
export function normalizeDigits(text: string): string {
  return text.replace(/[০-৯]/g, (ch) => String(BN_DIGITS.indexOf(ch)));
}

const BD_PHONE_RE = /(?:\+?880|0)?[\s-]*1[3-9](?:[\s-]*\d){8}\b/;

const INSIDE_DHAKA_KEYWORDS = [
  'uttara',
  'mirpur',
  'dhanmondi',
  'gulshan',
  'banani',
  'bashundhara',
  'mohammadpur',
  'motijheel',
  'badda',
  'rampura',
  'khilgaon',
  'farmgate',
  'jatrabari',
  'wari',
  'tejgaon',
  'shyamoli',
  'adabor',
  'banasree',
  'baridhara',
  'malibagh',
  'moghbazar',
  'lalmatia',
  'pallabi',
  'old dhaka',
  'dhaka',
  'উত্তরা',
  'মিরপুর',
  'ধানমন্ডি',
  'গুলশান',
  'বনানী',
  'বসুন্ধরা',
  'মোহাম্মদপুর',
  'মতিঝিল',
  'বাড্ডা',
  'রামপুরা',
  'খিলগাঁও',
  'ফার্মগেট',
  'ঢাকা',
];

const OUTSIDE_DHAKA_KEYWORDS = [
  'chattogram',
  'chittagong',
  'sylhet',
  'khulna',
  'rajshahi',
  'barishal',
  'barisal',
  'rangpur',
  'mymensingh',
  'cumilla',
  'comilla',
  'bogura',
  'bogra',
  'cox',
  'jashore',
  'jessore',
  'noakhali',
  'feni',
  'pabna',
  'dinajpur',
  'tangail',
  'kushtia',
  'faridpur',
  'চট্টগ্রাম',
  'সিলেট',
  'খুলনা',
  'রাজশাহী',
  'বরিশাল',
  'রংপুর',
  'ময়মনসিংহ',
  'কুমিল্লা',
  'বগুড়া',
  'কক্সবাজার',
  'যশোর',
  'নোয়াখালী',
  'ফেনী',
  'পাবনা',
  'টাঙ্গাইল',
];

function detectZone(text: string): 'inside_dhaka' | 'outside_dhaka' | null {
  const lower = text.toLowerCase();
  // Check outside-Dhaka keywords first so e.g. "Chattogram" wins over generic mentions,
  // unless an explicit Dhaka area is present without an outside district.
  if (OUTSIDE_DHAKA_KEYWORDS.some((kw) => lower.includes(kw))) return 'outside_dhaka';
  if (INSIDE_DHAKA_KEYWORDS.some((kw) => lower.includes(kw))) return 'inside_dhaka';
  return null;
}

function stripLabel(line: string, pattern: RegExp): string {
  return line.replace(pattern, '').trim();
}

/**
 * Parse a pasted WhatsApp / Messenger order snippet into structured checkout fields.
 * Supports multi-line labeled format ("Name: ...\nPhone: ...\nAddress: ...") and
 * single-line comma-separated format ("Sumaiya Akter, 01711223344, House 10, Uttara, Dhaka").
 */
export function parseOrderText(raw: string): ParsedOrderDetails {
  const cleaned = normalizeDigits(raw).trim();
  if (!cleaned) {
    return { name: null, phone: null, address: null, zoneHint: null };
  }

  let phone: string | null = null;
  let withoutPhone = cleaned;
  const phoneMatch = cleaned.match(BD_PHONE_RE);
  if (phoneMatch) {
    const digits = phoneMatch[0].replace(/\D/g, '');
    if (digits.startsWith('880') && digits.length === 13) {
      phone = '0' + digits.slice(3);
    } else if (digits.length === 10 && digits.startsWith('1')) {
      phone = '0' + digits;
    } else if (digits.length === 11 && digits.startsWith('01')) {
      phone = digits;
    }
    withoutPhone = (
      cleaned.slice(0, phoneMatch.index) +
      ' ' +
      cleaned.slice((phoneMatch.index ?? 0) + phoneMatch[0].length)
    ).trim();
  }

  const lines = withoutPhone
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let name: string | null = null;
  let address: string | null = null;
  const remaining: string[] = [];

  const NAME_LABEL = /^(?:name|full\s*name|customer|নাম)\s*[:：-]\s*/i;
  const PHONE_LABEL = /^(?:phone|mobile|cell|number|contact|মোবাইল|ফোন|নাম্বার)\s*[:：-]?\s*$/i;
  const ADDR_LABEL = /^(?:address|full\s*address|delivery\s*address|location|ঠিকানা)\s*[:：-]\s*/i;

  for (const line of lines) {
    if (PHONE_LABEL.test(line)) continue;
    if (NAME_LABEL.test(line)) {
      name = stripLabel(line, NAME_LABEL) || name;
      continue;
    }
    if (ADDR_LABEL.test(line)) {
      const val = stripLabel(line, ADDR_LABEL);
      if (val) address = address ? `${address}, ${val}` : val;
      continue;
    }
    remaining.push(line);
  }

  if (remaining.length === 1 && !name && !address && remaining[0].includes(',')) {
    // Single-line comma-separated format: "Sumaiya Akter, House 10, Uttara, Dhaka"
    const parts = remaining[0]
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      name = parts[0];
      address = parts.slice(1).join(', ');
    } else if (parts.length === 1) {
      address = parts[0];
    }
  } else if (remaining.length > 0) {
    if (!name) {
      const first = remaining.shift()!;
      // Clean trailing punctuation left over from removing an inline phone
      const trimmedFirst = first.replace(/[,;:\-–]+$/, '').trim();
      if (trimmedFirst) name = trimmedFirst;
    }
    if (remaining.length > 0) {
      const rest = remaining
        .join(', ')
        .replace(/^[,;:\-–\s]+/, '')
        .trim();
      if (rest) address = address ? `${address}, ${rest}` : rest;
    }
  }

  if (address) {
    address = address
      .replace(/\s*,\s*,\s*/g, ', ')
      .replace(/^[,;\s]+|[,;\s]+$/g, '')
      .trim();
  }

  return {
    name: name || null,
    phone,
    address: address || null,
    zoneHint: detectZone(cleaned),
  };
}
