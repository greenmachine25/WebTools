import { useState, useCallback } from 'react';
import { safeGetJson, safeSetJson } from '../../utils/storage';

const STORAGE_KEY = 'componentGeneratorPresets';
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Custom hook for managing ComponentGenerator user presets in localStorage.
 */
export function useComponentPresets(currentProps, applyProps) {
  const [presets, setPresets] = useState(() => {
    return safeGetJson(STORAGE_KEY, {}, isPlainObject);
  });
  const [presetName, setPresetName] = useState('');

  const savePreset = useCallback(() => {
    if (!presetName.trim()) {
      alert("Enter a preset name");
      return;
    }
    const newPresets = {
      ...presets,
      [presetName]: { ...currentProps }
    };
    setPresets(newPresets);
    safeSetJson(STORAGE_KEY, newPresets);
    setPresetName('');
  }, [presetName, presets, currentProps]);

  const deletePreset = useCallback(() => {
    if (!presetName.trim()) {
      alert("Enter the name of the preset to delete, or load it first.");
      return;
    }
    if (!presets[presetName]) {
      alert("Preset not found.");
      return;
    }
    if (!window.confirm(`Delete preset "${presetName}"?`)) return;
    const newPresets = { ...presets };
    delete newPresets[presetName];
    setPresets(newPresets);
    safeSetJson(STORAGE_KEY, newPresets);
    setPresetName('');
  }, [presetName, presets]);

  const loadPreset = useCallback((name) => {
    if (!name || !presets[name]) return;
    applyProps(presets[name]);
  }, [presets, applyProps]);

  return {
    presets,
    presetName,
    setPresetName,
    savePreset,
    deletePreset,
    loadPreset
  };
}
