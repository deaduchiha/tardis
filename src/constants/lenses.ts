export enum LensType {
  NORMAL = 'NORMAL',
  TWO_CENTERS = 'TWO_CENTERS',
  GRADUAL = 'GRADUAL',
}

export const LensTypeLabels: Record<LensType, string> = {
  [LensType.NORMAL]: 'تک دید',
  [LensType.TWO_CENTERS]: 'دو کانونه',
  [LensType.GRADUAL]: 'تدریجی',
};
