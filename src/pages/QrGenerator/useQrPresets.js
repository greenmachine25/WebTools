import { useState } from 'react';
import { safeGetJson, safeSetJson } from '../../utils/storage';

const DEFAULT_PRESETS = [
  {
    id: 'default-black',
    isGradient: false,
    singleColor: '#000000',
    color1: '#000000',
    color2: '#000000',
    isRounded: true,
    dotType: 'rounded'
  },
  {
    id: 'default-cyan',
    isGradient: true,
    singleColor: '#40E0D0',
    color1: '#40E0D0',
    color2: '#12a5d1',
    isRounded: true,
    dotType: 'rounded'
  }
];

export function useQrPresets() {
  const [savedPresets, setSavedPresets] = useState(() => {
    return safeGetJson('qrPresetsHistory', DEFAULT_PRESETS, Array.isArray);
  });

  const savePreset = (presetData) => {
    const newPreset = {
      id: Date.now().toString(),
      ...presetData
    };
    const updated = [...savedPresets, newPreset];
    setSavedPresets(updated);
    safeSetJson('qrPresetsHistory', updated);
  };

  const deletePreset = (id) => {
    const updated = savedPresets.filter(p => p.id !== id);
    setSavedPresets(updated);
    safeSetJson('qrPresetsHistory', updated);
  };

  return { savedPresets, savePreset, deletePreset };
}
