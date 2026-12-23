export interface CountryOption {
  name: string;
  code: string;
  flag: string;
}

export interface CountryPhoneRule {
  code: string;
  countryName: string;
  minDigits: number;
  maxDigits: number;
  pattern: RegExp;
  stripLeadingZero?: boolean;
  example: string;
  lengthLabel: string;
}

export const COUNTRIES_LIST: CountryOption[] = [
  { name: 'Mali', code: '+223', flag: '🇲🇱' },
  { name: "Côte d'Ivoire", code: '+225', flag: '🇨🇮' },
  { name: 'Sénégal', code: '+221', flag: '🇸🇳' },
  { name: 'Burkina Faso', code: '+226', flag: '🇧🇫' },
  { name: 'Guinée', code: '+224', flag: '🇬🇳' },
  { name: 'France', code: '+33', flag: '🇫🇷' },
  { name: 'Cameroun', code: '+237', flag: '🇨🇲' },
  { name: 'Maroc', code: '+212', flag: '🇲🇦' },
  { name: 'Algérie', code: '+213', flag: '🇩🇿' },
  { name: 'Tunisie', code: '+216', flag: '🇹🇳' },
  { name: 'Bénin', code: '+229', flag: '🇧🇯' },
  { name: 'Togo', code: '+228', flag: '🇹🇬' },
  { name: 'Niger', code: '+227', flag: '🇳🇪' },
  { name: 'Gabon', code: '+241', flag: '🇬🇦' },
  { name: 'Congo', code: '+242', flag: '🇨🇬' },
  { name: 'RDC', code: '+243', flag: '🇨🇩' },
  { name: 'Canada', code: '+1', flag: '🇨🇦' },
  { name: 'États-Unis', code: '+1', flag: '🇺🇸' },
  { name: 'Belgique', code: '+32', flag: '🇧🇪' },
  { name: 'Suisse', code: '+41', flag: '🇨🇭' },
  { name: 'Espagne', code: '+34', flag: '🇪🇸' },
  { name: 'Italie', code: '+39', flag: '🇮🇹' },
  { name: 'Allemagne', code: '+49', flag: '🇩🇪' },
  { name: 'Nigeria', code: '+234', flag: '🇳🇬' },
  { name: 'Ghana', code: '+233', flag: '🇬🇭' },
  { name: 'Turquie', code: '+90', flag: '🇹🇷' },
  { name: 'Brésil', code: '+55', flag: '🇧🇷' },
];

export const COUNTRY_PHONE_RULES: Record<string, CountryPhoneRule> = {
  '+223': {
    code: '+223',
    countryName: 'Mali',
    minDigits: 8,
    maxDigits: 8,
    pattern: /^[2456789]\d{7}$/,
    example: '96 15 80 59',
    lengthLabel: '8 chiffres',
  },
  '+237': {
    code: '+237',
    countryName: 'Cameroun',
    minDigits: 9,
    maxDigits: 9,
    pattern: /^[236]\d{8}$/,
    example: '6 74 82 91 05',
    lengthLabel: '9 chiffres (commençant par 6, 2 ou 3)',
  },
  '+225': {
    code: '+225',
    countryName: "Côte d'Ivoire",
    minDigits: 10,
    maxDigits: 10,
    pattern: /^(0[157]|2[157])\d{8}$/,
    example: '07 48 29 10 53',
    lengthLabel: '10 chiffres',
  },
  '+221': {
    code: '+221',
    countryName: 'Sénégal',
    minDigits: 9,
    maxDigits: 9,
    pattern: /^[37]\d{8}$/,
    example: '77 482 91 05',
    lengthLabel: '9 chiffres',
  },
  '+226': {
    code: '+226',
    countryName: 'Burkina Faso',
    minDigits: 8,
    maxDigits: 8,
    pattern: /^[02567]\d{7}$/,
    example: '70 48 29 15',
    lengthLabel: '8 chiffres',
  },
  '+224': {
    code: '+224',
    countryName: 'Guinée',
    minDigits: 9,
    maxDigits: 9,
    pattern: /^[36]\d{8}$/,
    example: '620 48 29 15',
    lengthLabel: '9 chiffres',
  },
  '+33': {
    code: '+33',
    countryName: 'France',
    minDigits: 9,
    maxDigits: 9,
    pattern: /^[1-9]\d{8}$/,
    stripLeadingZero: true,
    example: '6 48 29 10 53',
    lengthLabel: '9 chiffres (sans le 0 initial)',
  },
  '+212': {
    code: '+212',
    countryName: 'Maroc',
    minDigits: 9,
    maxDigits: 9,
    pattern: /^[567]\d{8}$/,
    stripLeadingZero: true,
    example: '6 48 29 10 53',
    lengthLabel: '9 chiffres',
  },
  '+213': {
    code: '+213',
    countryName: 'Algérie',
    minDigits: 9,
    maxDigits: 9,
    pattern: /^[567]\d{8}$/,
    stripLeadingZero: true,
    example: '5 50 48 29 15',
    lengthLabel: '9 chiffres',
  },
  '+216': {
    code: '+216',
    countryName: 'Tunisie',
    minDigits: 8,
    maxDigits: 8,
    pattern: /^[234579]\d{7}$/,
    example: '20 482 915',
    lengthLabel: '8 chiffres',
  },
  '+229': {
    code: '+229',
    countryName: 'Bénin',
    minDigits: 8,
    maxDigits: 10,
    pattern: /^([24569]\d{7}|01\d{8})$/,
    example: '01 97 48 29 15',
    lengthLabel: '8 ou 10 chiffres',
  },
  '+228': {
    code: '+228',
    countryName: 'Togo',
    minDigits: 8,
    maxDigits: 8,
    pattern: /^[279]\d{7}$/,
    example: '90 48 29 15',
    lengthLabel: '8 chiffres',
  },
  '+227': {
    code: '+227',
    countryName: 'Niger',
    minDigits: 8,
    maxDigits: 8,
    pattern: /^[289]\d{7}$/,
    example: '90 48 29 15',
    lengthLabel: '8 chiffres',
  },
  '+241': {
    code: '+241',
    countryName: 'Gabon',
    minDigits: 7,
    maxDigits: 8,
    pattern: /^0?[1-7]\d{6,7}$/,
    example: '07 48 29 15',
    lengthLabel: '7 à 8 chiffres',
  },
  '+242': {
    code: '+242',
    countryName: 'Congo',
    minDigits: 9,
    maxDigits: 9,
    pattern: /^0[1-6]\d{7}$/,
    example: '06 482 91 05',
    lengthLabel: '9 chiffres',
  },
  '+243': {
    code: '+243',
    countryName: 'RDC',
    minDigits: 9,
    maxDigits: 9,
    pattern: /^[89]\d{8}$/,
    stripLeadingZero: true,
    example: '81 482 91 05',
    lengthLabel: '9 chiffres',
  },
  '+1': {
    code: '+1',
    countryName: 'Canada / États-Unis',
    minDigits: 10,
    maxDigits: 10,
    pattern: /^[2-9]\d{2}[2-9]\d{6}$/,
    example: '514 482 9105',
    lengthLabel: '10 chiffres',
  },
  '+32': {
    code: '+32',
    countryName: 'Belgique',
    minDigits: 8,
    maxDigits: 9,
    pattern: /^[1-9]\d{7,8}$/,
    stripLeadingZero: true,
    example: '470 48 29 15',
    lengthLabel: '8 à 9 chiffres',
  },
  '+41': {
    code: '+41',
    countryName: 'Suisse',
    minDigits: 9,
    maxDigits: 9,
    pattern: /^[1-9]\d{8}$/,
    stripLeadingZero: true,
    example: '79 482 91 05',
    lengthLabel: '9 chiffres',
  },
  '+34': {
    code: '+34',
    countryName: 'Espagne',
    minDigits: 9,
    maxDigits: 9,
    pattern: /^[6789]\d{8}$/,
    example: '648 29 10 53',
    lengthLabel: '9 chiffres',
  },
  '+39': {
    code: '+39',
    countryName: 'Italie',
    minDigits: 9,
    maxDigits: 10,
    pattern: /^[03]\d{8,9}$/,
    example: '320 482 9105',
    lengthLabel: '9 à 10 chiffres',
  },
  '+49': {
    code: '+49',
    countryName: 'Allemagne',
    minDigits: 10,
    maxDigits: 11,
    pattern: /^[1-9]\d{9,10}$/,
    stripLeadingZero: true,
    example: '151 48291053',
    lengthLabel: '10 à 11 chiffres',
  },
  '+234': {
    code: '+234',
    countryName: 'Nigeria',
    minDigits: 10,
    maxDigits: 10,
    pattern: /^[789][01]\d{8}$/,
    stripLeadingZero: true,
    example: '803 482 9105',
    lengthLabel: '10 chiffres',
  },
  '+233': {
    code: '+233',
    countryName: 'Ghana',
    minDigits: 9,
    maxDigits: 9,
    pattern: /^[235]\d{8}$/,
    stripLeadingZero: true,
    example: '24 482 9105',
    lengthLabel: '9 chiffres',
  },
  '+90': {
    code: '+90',
    countryName: 'Turquie',
    minDigits: 10,
    maxDigits: 10,
    pattern: /^[2-5]\d{9}$/,
    stripLeadingZero: true,
    example: '532 482 91 05',
    lengthLabel: '10 chiffres',
  },
  '+55': {
    code: '+55',
    countryName: 'Brésil',
    minDigits: 10,
    maxDigits: 11,
    pattern: /^[1-9]{2}9?\d{8}$/,
    example: '11 94829 1053',
    lengthLabel: '10 à 11 chiffres',
  },
};

export function getCountryPhoneRule(countryCode: string): CountryPhoneRule | null {
  return COUNTRY_PHONE_RULES[countryCode.trim()] ?? null;
}

const ASC_SEQ = '01234567890123456789';
const DESC_SEQ = '98765432109876543210';

export function isFakePhoneDigits(digits: string): boolean {
  if (!digits || digits.length < 7) return true;
  // All identical digits (e.g. 00000000, 11111111, 99999999)
  if (/^(\d)\1+$/.test(digits)) return true;
  // Repeating 2-digit block (e.g. 12121212, 01010101)
  if (/^(\d{2})\1{3,}$/.test(digits)) return true;
  // Repeating 3-digit block across 9+ digits (e.g. 123123123)
  if (/^(\d{3})\1{2,}$/.test(digits)) return true;
  // Full sequential ascending or descending (e.g. 12345678, 87654321, 012345678)
  if (ASC_SEQ.includes(digits) || DESC_SEQ.includes(digits)) return true;
  // Operator prefix + 6+ identical digits (e.g. 600000000, 0700000000, 70000000)
  if (/^\d{1,3}(\d)\1{5,}$/.test(digits)) return true;
  // Operator prefix + 7+ consecutive ascending/descending digits (e.g. 612345678, 0712345678)
  for (const offset of [1, 2]) {
    const tail = digits.slice(offset);
    if (tail.length >= 7 && (ASC_SEQ.includes(tail) || DESC_SEQ.includes(tail))) {
      return true;
    }
  }
  return false;
}

export type PhoneValidationResult =
  | {
      ok: true;
      countryCode: string;
      normalizedPhone: string;
      phoneKey: string;
      displayPhone: string;
    }
  | {
      ok: false;
      error: string;
    };

export function validateAndNormalizePhone(
  countryCode: string,
  rawPhone: string
): PhoneValidationResult {
  const cleanCountry = String(countryCode || '').trim();
  const rule = COUNTRY_PHONE_RULES[cleanCountry];
  if (!rule) {
    return {
      ok: false,
      error: 'Veuillez sélectionner un pays valide dans la liste.',
    };
  }

  let digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits) {
    return {
      ok: false,
      error: `Veuillez saisir un numéro WhatsApp valide pour ${rule.countryName} (${cleanCountry}).`,
    };
  }

  // Strip accidental repeated country dial code only if it matches the SELECTED country
  const dialDigits = cleanCountry.slice(1);
  if (digits.startsWith(dialDigits) && digits.length - dialDigits.length >= rule.minDigits) {
    digits = digits.slice(dialDigits.length);
  }

  // Strip trunk '0' only for countries where national format includes leading 0
  if (rule.stripLeadingZero && digits.startsWith('0') && digits.length > rule.minDigits) {
    digits = digits.slice(1);
  }

  if (digits.length < rule.minDigits || digits.length > rule.maxDigits) {
    if (cleanCountry === '+237' && digits.length === 8) {
      return {
        ok: false,
        error:
          'Numéro invalide pour Cameroun (+237) : 9 chiffres requis (ex: 6 74 82 91 05). Si votre numéro a 8 chiffres (ex: Mali +223), choisissez Mali dans la liste des pays.',
      };
    }
    if (cleanCountry === '+223' && digits.length !== 8) {
      return {
        ok: false,
        error:
          'Numéro invalide pour Mali (+223) : exactement 8 chiffres requis (ex: 96 15 80 59).',
      };
    }
    return {
      ok: false,
      error: `Numéro invalide pour ${rule.countryName} (${cleanCountry}) : ${rule.lengthLabel} requis (ex: ${rule.example}).`,
    };
  }

  if (isFakePhoneDigits(digits)) {
    return {
      ok: false,
      error: 'Numéro WhatsApp invalide ou fictif détecté. Utilisez votre vrai numéro actif.',
    };
  }

  if (!rule.pattern.test(digits)) {
    if (cleanCountry === '+237') {
      return {
        ok: false,
        error:
          'Numéro invalide pour Cameroun (+237) : un numéro camerounais à 9 chiffres doit commencer par 6, 2 ou 3 (ex: 6 74 82 91 05).',
      };
    }
    return {
      ok: false,
      error: `Format invalide pour ${rule.countryName} (${cleanCountry}) : ${rule.lengthLabel} (ex: ${rule.example}).`,
    };
  }

  return {
    ok: true,
    countryCode: cleanCountry,
    normalizedPhone: digits,
    phoneKey: `${cleanCountry}:${digits}`,
    displayPhone: `${cleanCountry} ${digits}`,
  };
}

export function validatePhoneLabel(label?: string | null): PhoneValidationResult {
  if (!label || typeof label !== 'string') {
    return { ok: false, error: 'Aucun numéro de compte WhatsApp connecté.' };
  }
  const trimmed = label.trim();
  const colonMatch = trimmed.match(/^(\+\d{1,4}):(\d{6,15})$/);
  if (colonMatch) {
    return validateAndNormalizePhone(colonMatch[1], colonMatch[2]);
  }
  const spaceMatch = trimmed.match(/^(\+\d{1,4})\s*[:\-\s]\s*(.+)$/);
  if (spaceMatch) {
    return validateAndNormalizePhone(spaceMatch[1], spaceMatch[2]);
  }
  return {
    ok: false,
    error: 'Format de numéro WhatsApp invalide.',
  };
}
