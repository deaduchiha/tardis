export const BillType = {
  SUNNY: 'SUNNY',
  MEDICAL: 'MEDICAL',
  REPAIR: 'REPAIR',
} as const;

export type BillTypeValue = (typeof BillType)[keyof typeof BillType];

export const BillTypeLabels: Record<BillTypeValue, string> = {
  SUNNY: 'آفتابی',
  MEDICAL: 'طبی',
  REPAIR: 'تعمیر',
};

export const BillLensType = {
  NORMAL: 'NORMAL',
  TWO_CENTERS: 'TWO_CENTERS',
  GRADUAL: 'GRADUAL',
} as const;

export type BillLensTypeValue = (typeof BillLensType)[keyof typeof BillLensType];

export const BillLensTypeLabels: Record<BillLensTypeValue, string> = {
  NORMAL: 'تک دید',
  TWO_CENTERS: 'دو کانونی',
  GRADUAL: 'تدریجی',
};

export const RepairItem = {
  TAVIZ_FANAR: 'TAVIZ_FANAR',
  TAVIZ_LOULA: 'TAVIZ_LOULA',
  TAVIZ_DASTE: 'TAVIZ_DASTE',
  TAMIR_BADANE: 'TAMIR_BADANE',
  TAMIR_DASTE: 'TAMIR_DASTE',
  JOOSH_MAMOULI: 'JOOSH_MAMOULI',
  JOOSH_TITANIUM: 'JOOSH_TITANIUM',
  SAKHT: 'SAKHT',
} as const;

export type RepairItemValue = (typeof RepairItem)[keyof typeof RepairItem];

export const RepairItemLabels: Record<RepairItemValue, string> = {
  TAVIZ_FANAR: 'تعویض فنر',
  TAVIZ_LOULA: 'تعویض لولا',
  TAVIZ_DASTE: 'تعویض دسته',
  TAMIR_BADANE: 'تعمیر بدنه',
  TAMIR_DASTE: 'تعمیر دسته',
  JOOSH_MAMOULI: 'جوش معمولی',
  JOOSH_TITANIUM: 'جوش تیتانیوم',
  SAKHT: 'ساخت',
};

export const RepairSend = {
  COMPANY: 'COMPANY',
  TEHRAN: 'TEHRAN',
  SARI: 'SARI',
} as const;

export type RepairSendValue = (typeof RepairSend)[keyof typeof RepairSend];

export const RepairSendLabels: Record<RepairSendValue, string> = {
  COMPANY: 'شرکت',
  TEHRAN: 'تهران',
  SARI: 'ساری',
};
