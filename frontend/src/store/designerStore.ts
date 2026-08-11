import { create } from 'zustand';

interface DesignerState {
  provider: string;
  region: string;
  setProvider: (provider: string) => void;
  setRegion: (region: string) => void;
  reset: () => void;
}

export const useDesignerStore = create<DesignerState>((set) => ({
  provider: 'aws',
  region: 'ap-south-1',
  setProvider: (provider) => set({ provider }),
  setRegion: (region) => set({ region }),
  reset: () => set({ provider: 'aws', region: 'ap-south-1' }),
}));
