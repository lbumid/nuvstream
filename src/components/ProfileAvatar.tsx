import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import React from 'react';
import { Text, View } from 'react-native';

import { getCharacterAvatar } from '@/features/profiles/avatars';

type ProfileAvatarProps = {
  avatarId: string;
  size?: number;
  isKids?: boolean;
  isLocked?: boolean;
  selected?: boolean;
  rounded?: 'squircle' | 'circle';
};

function Eyes({ s, color = '#18181b', y = 0.44, gap = 0.11, eyeSize = 0.08 }: { s: number; color?: string; y?: number; gap?: number; eyeSize?: number }) {
  const d = Math.max(2, s * eyeSize);
  const top = s * y - d / 2;
  const cx = s * 0.5;
  const offset = s * gap;
  return (
    <>
      <View style={{ position: 'absolute', left: cx - offset - d / 2, top, width: d, height: d, borderRadius: d / 2, backgroundColor: color }} />
      <View style={{ position: 'absolute', left: cx + offset - d / 2, top, width: d, height: d, borderRadius: d / 2, backgroundColor: color }} />
    </>
  );
}

function CharacterArtwork({ avatarId, size }: { avatarId: string; size: number }) {
  const s = size;
  const cx = s * 0.5;

  switch (avatarId) {
    case 'heisenberg': {
      const headW = s * 0.46;
      const headH = s * 0.5;
      return (
        <>
          {/* Shirt / Collar */}
          <View style={{ position: 'absolute', bottom: -s * 0.06, left: cx - s * 0.34, width: s * 0.68, height: s * 0.28, borderRadius: s * 0.2, backgroundColor: '#15803d' }} />
          {/* Head */}
          <View style={{ position: 'absolute', top: s * 0.28, left: cx - headW / 2, width: headW, height: headH, borderRadius: headW * 0.45, backgroundColor: '#f1c29b' }} />
          {/* Pork-pie hat brim */}
          <View style={{ position: 'absolute', top: s * 0.26, left: cx - s * 0.36, width: s * 0.72, height: Math.max(3, s * 0.075), borderRadius: s * 0.04, backgroundColor: '#18181b' }} />
          {/* Hat crown */}
          <View style={{ position: 'absolute', top: s * 0.11, left: cx - s * 0.22, width: s * 0.44, height: s * 0.17, borderTopLeftRadius: s * 0.06, borderTopRightRadius: s * 0.06, backgroundColor: '#27272a' }} />
          <View style={{ position: 'absolute', top: s * 0.23, left: cx - s * 0.22, width: s * 0.44, height: Math.max(2, s * 0.04), backgroundColor: '#52525b' }} />
          {/* Sunglasses */}
          <View style={{ position: 'absolute', top: s * 0.42, left: cx - s * 0.19, width: s * 0.16, height: s * 0.1, borderRadius: s * 0.02, backgroundColor: '#09090b', borderWidth: Math.max(1, s * 0.015), borderColor: '#d4d4d8' }} />
          <View style={{ position: 'absolute', top: s * 0.42, left: cx + s * 0.03, width: s * 0.16, height: s * 0.1, borderRadius: s * 0.02, backgroundColor: '#09090b', borderWidth: Math.max(1, s * 0.015), borderColor: '#d4d4d8' }} />
          <View style={{ position: 'absolute', top: s * 0.45, left: cx - s * 0.03, width: s * 0.06, height: Math.max(1.5, s * 0.02), backgroundColor: '#d4d4d8' }} />
          {/* Mustache & Goatee */}
          <View style={{ position: 'absolute', top: s * 0.59, left: cx - s * 0.1, width: s * 0.2, height: s * 0.055, borderRadius: s * 0.02, backgroundColor: '#451a03' }} />
          <View style={{ position: 'absolute', top: s * 0.65, left: cx - s * 0.075, width: s * 0.15, height: s * 0.13, borderBottomLeftRadius: s * 0.08, borderBottomRightRadius: s * 0.08, backgroundColor: '#451a03' }} />
        </>
      );
    }

    case 'jesse': {
      const headW = s * 0.46;
      return (
        <>
          {/* Hoodie */}
          <View style={{ position: 'absolute', bottom: -s * 0.06, left: cx - s * 0.36, width: s * 0.72, height: s * 0.3, borderRadius: s * 0.22, backgroundColor: '#eab308' }} />
          {/* Head */}
          <View style={{ position: 'absolute', top: s * 0.28, left: cx - headW / 2, width: headW, height: s * 0.48, borderRadius: headW * 0.45, backgroundColor: '#f3c6a5' }} />
          {/* Knit Beanie */}
          <View style={{ position: 'absolute', top: s * 0.12, left: cx - s * 0.25, width: s * 0.5, height: s * 0.24, borderTopLeftRadius: s * 0.22, borderTopRightRadius: s * 0.22, backgroundColor: '#dc2626' }} />
          <View style={{ position: 'absolute', top: s * 0.29, left: cx - s * 0.26, width: s * 0.52, height: s * 0.08, borderRadius: s * 0.04, backgroundColor: '#b91c1c' }} />
          <Eyes s={s} y={0.48} gap={0.1} eyeSize={0.075} color="#1e293b" />
          {/* Goatee */}
          <View style={{ position: 'absolute', top: s * 0.64, left: cx - s * 0.06, width: s * 0.12, height: s * 0.09, borderRadius: s * 0.04, backgroundColor: '#78350f' }} />
        </>
      );
    }

    case 'saul': {
      const headW = s * 0.44;
      return (
        <>
          {/* Suit & Loud Tie */}
          <View style={{ position: 'absolute', bottom: -s * 0.06, left: cx - s * 0.36, width: s * 0.72, height: s * 0.28, borderRadius: s * 0.2, backgroundColor: '#1e293b' }} />
          <View style={{ position: 'absolute', bottom: 0, left: cx - s * 0.06, width: s * 0.12, height: s * 0.22, backgroundColor: '#fb7185' }} />
          {/* Head */}
          <View style={{ position: 'absolute', top: s * 0.25, left: cx - headW / 2, width: headW, height: s * 0.5, borderRadius: headW * 0.42, backgroundColor: '#f3c6a5' }} />
          {/* Combover hair */}
          <View style={{ position: 'absolute', top: s * 0.16, left: cx - s * 0.23, width: s * 0.46, height: s * 0.15, borderTopLeftRadius: s * 0.16, borderTopRightRadius: s * 0.12, backgroundColor: '#5c3a21' }} />
          <Eyes s={s} y={0.46} gap={0.095} eyeSize={0.07} />
          {/* Smirk */}
          <View style={{ position: 'absolute', top: s * 0.61, left: cx - s * 0.08, width: s * 0.16, height: Math.max(2, s * 0.035), borderRadius: s * 0.02, backgroundColor: '#9a3412', transform: [{ rotate: '-6deg' }] }} />
        </>
      );
    }

    case 'gus': {
      const headW = s * 0.45;
      return (
        <>
          {/* Yellow Shirt & Tie */}
          <View style={{ position: 'absolute', bottom: -s * 0.06, left: cx - s * 0.35, width: s * 0.7, height: s * 0.28, borderRadius: s * 0.2, backgroundColor: '#facc15' }} />
          <View style={{ position: 'absolute', bottom: 0, left: cx - s * 0.045, width: s * 0.09, height: s * 0.22, backgroundColor: '#18181b' }} />
          {/* Head */}
          <View style={{ position: 'absolute', top: s * 0.24, left: cx - headW / 2, width: headW, height: s * 0.5, borderRadius: headW * 0.44, backgroundColor: '#8d5524' }} />
          {/* Neat Hair */}
          <View style={{ position: 'absolute', top: s * 0.18, left: cx - s * 0.22, width: s * 0.44, height: s * 0.12, borderTopLeftRadius: s * 0.18, borderTopRightRadius: s * 0.18, backgroundColor: '#18181b' }} />
          {/* Glasses */}
          <View style={{ position: 'absolute', top: s * 0.41, left: cx - s * 0.18, width: s * 0.15, height: s * 0.1, borderRadius: s * 0.03, borderWidth: Math.max(1.5, s * 0.02), borderColor: '#e4e4e7' }} />
          <View style={{ position: 'absolute', top: s * 0.41, left: cx + s * 0.03, width: s * 0.15, height: s * 0.1, borderRadius: s * 0.03, borderWidth: Math.max(1.5, s * 0.02), borderColor: '#e4e4e7' }} />
          <Eyes s={s} y={0.46} gap={0.105} eyeSize={0.055} color="#09090b" />
        </>
      );
    }

    case 'spiderman': {
      const headW = s * 0.52;
      return (
        <>
          {/* Suit shoulders */}
          <View style={{ position: 'absolute', bottom: -s * 0.06, left: cx - s * 0.36, width: s * 0.72, height: s * 0.26, borderRadius: s * 0.2, backgroundColor: '#1d4ed8' }} />
          {/* Mask Head */}
          <View style={{ position: 'absolute', top: s * 0.18, left: cx - headW / 2, width: headW, height: s * 0.58, borderRadius: headW * 0.48, backgroundColor: '#dc2626' }} />
          {/* Subtle web center line */}
          <View style={{ position: 'absolute', top: s * 0.19, left: cx - 0.5, width: 1, height: s * 0.55, backgroundColor: 'rgba(0,0,0,0.28)' }} />
          {/* Iconic angled white eyes */}
          <View style={{ position: 'absolute', top: s * 0.38, left: cx - s * 0.2, width: s * 0.16, height: s * 0.13, borderRadius: s * 0.04, backgroundColor: '#ffffff', borderWidth: Math.max(1.5, s * 0.03), borderColor: '#09090b', transform: [{ rotate: '18deg' }] }} />
          <View style={{ position: 'absolute', top: s * 0.38, left: cx + s * 0.04, width: s * 0.16, height: s * 0.13, borderRadius: s * 0.04, backgroundColor: '#ffffff', borderWidth: Math.max(1.5, s * 0.03), borderColor: '#09090b', transform: [{ rotate: '-18deg' }] }} />
        </>
      );
    }

    case 'batman': {
      const headW = s * 0.48;
      return (
        <>
          {/* Cape / Chest */}
          <View style={{ position: 'absolute', bottom: -s * 0.06, left: cx - s * 0.38, width: s * 0.76, height: s * 0.28, borderRadius: s * 0.2, backgroundColor: '#0f172a' }} />
          <View style={{ position: 'absolute', bottom: s * 0.03, left: cx - s * 0.1, width: s * 0.2, height: s * 0.09, borderRadius: s * 0.05, backgroundColor: '#facc15' }} />
          {/* Bat Ears */}
          <View style={{ position: 'absolute', top: s * 0.1, left: cx - s * 0.22, width: s * 0.1, height: s * 0.18, borderTopLeftRadius: s * 0.02, borderTopRightRadius: s * 0.08, backgroundColor: '#1e293b', transform: [{ rotate: '-8deg' }] }} />
          <View style={{ position: 'absolute', top: s * 0.1, left: cx + s * 0.12, width: s * 0.1, height: s * 0.18, borderTopLeftRadius: s * 0.08, borderTopRightRadius: s * 0.02, backgroundColor: '#1e293b', transform: [{ rotate: '8deg' }] }} />
          {/* Cowl */}
          <View style={{ position: 'absolute', top: s * 0.22, left: cx - headW / 2, width: headW, height: s * 0.54, borderRadius: headW * 0.4, backgroundColor: '#1e293b' }} />
          {/* Exposed Jaw */}
          <View style={{ position: 'absolute', top: s * 0.54, left: cx - s * 0.15, width: s * 0.3, height: s * 0.2, borderBottomLeftRadius: s * 0.12, borderBottomRightRadius: s * 0.12, backgroundColor: '#f1c29b' }} />
          {/* White slit eyes */}
          <View style={{ position: 'absolute', top: s * 0.41, left: cx - s * 0.16, width: s * 0.11, height: Math.max(2, s * 0.045), borderRadius: s * 0.02, backgroundColor: '#ffffff', transform: [{ rotate: '10deg' }] }} />
          <View style={{ position: 'absolute', top: s * 0.41, left: cx + s * 0.05, width: s * 0.11, height: Math.max(2, s * 0.045), borderRadius: s * 0.02, backgroundColor: '#ffffff', transform: [{ rotate: '-10deg' }] }} />
        </>
      );
    }

    case 'ironman': {
      const headW = s * 0.48;
      return (
        <>
          <View style={{ position: 'absolute', bottom: -s * 0.06, left: cx - s * 0.35, width: s * 0.7, height: s * 0.26, borderRadius: s * 0.2, backgroundColor: '#991b1b' }} />
          {/* Helmet */}
          <View style={{ position: 'absolute', top: s * 0.19, left: cx - headW / 2, width: headW, height: s * 0.56, borderRadius: headW * 0.36, backgroundColor: '#b91c1c' }} />
          {/* Gold Faceplate */}
          <View style={{ position: 'absolute', top: s * 0.28, left: cx - s * 0.18, width: s * 0.36, height: s * 0.42, borderRadius: s * 0.1, backgroundColor: '#fbbf24' }} />
          {/* Forehead red notch */}
          <View style={{ position: 'absolute', top: s * 0.24, left: cx - s * 0.06, width: s * 0.12, height: s * 0.08, backgroundColor: '#b91c1c' }} />
          {/* Glowing cyan eyes */}
          <View style={{ position: 'absolute', top: s * 0.42, left: cx - s * 0.15, width: s * 0.11, height: Math.max(2, s * 0.05), borderRadius: s * 0.02, backgroundColor: '#67e8f9' }} />
          <View style={{ position: 'absolute', top: s * 0.42, left: cx + s * 0.04, width: s * 0.11, height: Math.max(2, s * 0.05), borderRadius: s * 0.02, backgroundColor: '#67e8f9' }} />
          {/* Mouth slit */}
          <View style={{ position: 'absolute', top: s * 0.61, left: cx - s * 0.09, width: s * 0.18, height: Math.max(1.5, s * 0.03), backgroundColor: '#92400e' }} />
        </>
      );
    }

    case 'deadpool': {
      const headW = s * 0.5;
      return (
        <>
          <View style={{ position: 'absolute', bottom: -s * 0.06, left: cx - s * 0.35, width: s * 0.7, height: s * 0.26, borderRadius: s * 0.2, backgroundColor: '#991b1b' }} />
          <View style={{ position: 'absolute', top: s * 0.19, left: cx - headW / 2, width: headW, height: s * 0.56, borderRadius: headW * 0.46, backgroundColor: '#dc2626' }} />
          {/* Black eye patches */}
          <View style={{ position: 'absolute', top: s * 0.35, left: cx - s * 0.2, width: s * 0.16, height: s * 0.22, borderRadius: s * 0.08, backgroundColor: '#09090b', transform: [{ rotate: '-10deg' }] }} />
          <View style={{ position: 'absolute', top: s * 0.35, left: cx + s * 0.04, width: s * 0.16, height: s * 0.22, borderRadius: s * 0.08, backgroundColor: '#09090b', transform: [{ rotate: '10deg' }] }} />
          {/* White slit eyes */}
          <View style={{ position: 'absolute', top: s * 0.43, left: cx - s * 0.16, width: s * 0.09, height: Math.max(2, s * 0.045), borderRadius: s * 0.02, backgroundColor: '#ffffff', transform: [{ rotate: '12deg' }] }} />
          <View style={{ position: 'absolute', top: s * 0.43, left: cx + s * 0.07, width: s * 0.09, height: Math.max(2, s * 0.045), borderRadius: s * 0.02, backgroundColor: '#ffffff', transform: [{ rotate: '-12deg' }] }} />
        </>
      );
    }

    case 'wonderwoman': {
      const headW = s * 0.44;
      return (
        <>
          {/* Dark hair */}
          <View style={{ position: 'absolute', top: s * 0.18, left: cx - s * 0.29, width: s * 0.58, height: s * 0.62, borderRadius: s * 0.24, backgroundColor: '#0f172a' }} />
          {/* Armor collar */}
          <View style={{ position: 'absolute', bottom: -s * 0.06, left: cx - s * 0.34, width: s * 0.68, height: s * 0.25, borderRadius: s * 0.18, backgroundColor: '#dc2626' }} />
          {/* Face */}
          <View style={{ position: 'absolute', top: s * 0.25, left: cx - headW / 2, width: headW, height: s * 0.48, borderRadius: headW * 0.45, backgroundColor: '#f3c6a5' }} />
          {/* Gold Tiara */}
          <View style={{ position: 'absolute', top: s * 0.25, left: cx - s * 0.22, width: s * 0.44, height: s * 0.09, borderTopLeftRadius: s * 0.04, borderTopRightRadius: s * 0.04, backgroundColor: '#fbbf24' }} />
          <View style={{ position: 'absolute', top: s * 0.26, left: cx - s * 0.04, width: s * 0.08, height: s * 0.07, borderRadius: s * 0.04, backgroundColor: '#dc2626' }} />
          <Eyes s={s} y={0.47} gap={0.095} eyeSize={0.075} color="#1e3a8a" />
        </>
      );
    }

    case 'spongebob': {
      const faceW = s * 0.52;
      return (
        <>
          {/* Shirt & Red Tie */}
          <View style={{ position: 'absolute', bottom: -s * 0.04, left: cx - s * 0.26, width: s * 0.52, height: s * 0.2, borderRadius: s * 0.06, backgroundColor: '#ffffff' }} />
          <View style={{ position: 'absolute', bottom: -s * 0.02, left: cx - s * 0.045, width: s * 0.09, height: s * 0.16, backgroundColor: '#dc2626' }} />
          {/* Yellow Square Sponge */}
          <View style={{ position: 'absolute', top: s * 0.18, left: cx - faceW / 2, width: faceW, height: s * 0.56, borderRadius: s * 0.1, backgroundColor: '#fde047' }} />
          {/* Sponge pores */}
          <View style={{ position: 'absolute', top: s * 0.23, left: cx - s * 0.2, width: s * 0.06, height: s * 0.06, borderRadius: s * 0.03, backgroundColor: '#ca8a04' }} />
          <View style={{ position: 'absolute', top: s * 0.26, left: cx + s * 0.15, width: s * 0.05, height: s * 0.05, borderRadius: s * 0.025, backgroundColor: '#ca8a04' }} />
          {/* Big Eyes */}
          <View style={{ position: 'absolute', top: s * 0.32, left: cx - s * 0.16, width: s * 0.15, height: s * 0.15, borderRadius: s * 0.075, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: s * 0.07, height: s * 0.07, borderRadius: s * 0.035, backgroundColor: '#0284c7' }} />
          </View>
          <View style={{ position: 'absolute', top: s * 0.32, left: cx + s * 0.01, width: s * 0.15, height: s * 0.15, borderRadius: s * 0.075, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: s * 0.07, height: s * 0.07, borderRadius: s * 0.035, backgroundColor: '#0284c7' }} />
          </View>
          {/* Buck teeth */}
          <View style={{ position: 'absolute', top: s * 0.57, left: cx - s * 0.08, width: s * 0.065, height: s * 0.07, borderRadius: 2, backgroundColor: '#ffffff' }} />
          <View style={{ position: 'absolute', top: s * 0.57, left: cx + s * 0.015, width: s * 0.065, height: s * 0.07, borderRadius: 2, backgroundColor: '#ffffff' }} />
        </>
      );
    }

    case 'rick': {
      const headW = s * 0.42;
      return (
        <>
          {/* Lab coat */}
          <View style={{ position: 'absolute', bottom: -s * 0.06, left: cx - s * 0.35, width: s * 0.7, height: s * 0.28, borderRadius: s * 0.2, backgroundColor: '#f8fafc' }} />
          <View style={{ position: 'absolute', bottom: 0, left: cx - s * 0.08, width: s * 0.16, height: s * 0.22, backgroundColor: '#67e8f9' }} />
          {/* Spiky blue hair */}
          <View style={{ position: 'absolute', top: s * 0.1, left: cx - s * 0.26, width: s * 0.52, height: s * 0.34, borderRadius: s * 0.14, backgroundColor: '#7dd3fc', transform: [{ rotate: '12deg' }] }} />
          <View style={{ position: 'absolute', top: s * 0.1, left: cx - s * 0.26, width: s * 0.52, height: s * 0.34, borderRadius: s * 0.14, backgroundColor: '#7dd3fc', transform: [{ rotate: '-18deg' }] }} />
          {/* Face */}
          <View style={{ position: 'absolute', top: s * 0.25, left: cx - headW / 2, width: headW, height: s * 0.5, borderRadius: headW * 0.42, backgroundColor: '#e2d1c3' }} />
          {/* Unibrow */}
          <View style={{ position: 'absolute', top: s * 0.37, left: cx - s * 0.15, width: s * 0.3, height: Math.max(2, s * 0.045), borderRadius: s * 0.02, backgroundColor: '#7dd3fc' }} />
          {/* Eyes */}
          <View style={{ position: 'absolute', top: s * 0.42, left: cx - s * 0.15, width: s * 0.12, height: s * 0.12, borderRadius: s * 0.06, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: Math.max(2, s * 0.03), height: Math.max(2, s * 0.03), borderRadius: s * 0.02, backgroundColor: '#09090b' }} />
          </View>
          <View style={{ position: 'absolute', top: s * 0.42, left: cx + s * 0.03, width: s * 0.12, height: s * 0.12, borderRadius: s * 0.06, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: Math.max(2, s * 0.03), height: Math.max(2, s * 0.03), borderRadius: s * 0.02, backgroundColor: '#09090b' }} />
          </View>
          {/* Drool */}
          <View style={{ position: 'absolute', top: s * 0.62, left: cx + s * 0.04, width: s * 0.06, height: s * 0.08, borderRadius: s * 0.03, backgroundColor: '#4ade80' }} />
        </>
      );
    }

    case 'homer': {
      const headW = s * 0.46;
      return (
        <>
          <View style={{ position: 'absolute', bottom: -s * 0.06, left: cx - s * 0.34, width: s * 0.68, height: s * 0.26, borderRadius: s * 0.2, backgroundColor: '#f8fafc' }} />
          {/* Two top hairs */}
          <View style={{ position: 'absolute', top: s * 0.14, left: cx - s * 0.06, width: s * 0.1, height: s * 0.1, borderRadius: s * 0.05, borderWidth: Math.max(1.5, s * 0.025), borderColor: '#18181b' }} />
          <View style={{ position: 'absolute', top: s * 0.14, left: cx - s * 0.01, width: s * 0.1, height: s * 0.1, borderRadius: s * 0.05, borderWidth: Math.max(1.5, s * 0.025), borderColor: '#18181b' }} />
          {/* Yellow Head */}
          <View style={{ position: 'absolute', top: s * 0.2, left: cx - headW / 2, width: headW, height: s * 0.56, borderRadius: headW * 0.48, backgroundColor: '#fde047' }} />
          {/* Big white eyes */}
          <View style={{ position: 'absolute', top: s * 0.34, left: cx - s * 0.17, width: s * 0.16, height: s * 0.16, borderRadius: s * 0.08, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: Math.max(2, s * 0.04), height: Math.max(2, s * 0.04), borderRadius: s * 0.02, backgroundColor: '#09090b' }} />
          </View>
          <View style={{ position: 'absolute', top: s * 0.34, left: cx + s * 0.01, width: s * 0.16, height: s * 0.16, borderRadius: s * 0.08, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: Math.max(2, s * 0.04), height: Math.max(2, s * 0.04), borderRadius: s * 0.02, backgroundColor: '#09090b' }} />
          </View>
          {/* Beard stubble */}
          <View style={{ position: 'absolute', top: s * 0.53, left: cx - s * 0.18, width: s * 0.36, height: s * 0.22, borderRadius: s * 0.12, backgroundColor: '#d6b382' }} />
        </>
      );
    }

    case 'pikachu': {
      const headW = s * 0.52;
      return (
        <>
          {/* Pointy Ears */}
          <View style={{ position: 'absolute', top: s * 0.08, left: cx - s * 0.27, width: s * 0.13, height: s * 0.28, borderRadius: s * 0.07, backgroundColor: '#fde047', transform: [{ rotate: '-22deg' }] }} />
          <View style={{ position: 'absolute', top: s * 0.08, left: cx - s * 0.29, width: s * 0.1, height: s * 0.11, borderRadius: s * 0.05, backgroundColor: '#18181b', transform: [{ rotate: '-22deg' }] }} />
          <View style={{ position: 'absolute', top: s * 0.08, left: cx + s * 0.14, width: s * 0.13, height: s * 0.28, borderRadius: s * 0.07, backgroundColor: '#fde047', transform: [{ rotate: '22deg' }] }} />
          <View style={{ position: 'absolute', top: s * 0.08, left: cx + s * 0.19, width: s * 0.1, height: s * 0.11, borderRadius: s * 0.05, backgroundColor: '#18181b', transform: [{ rotate: '22deg' }] }} />
          {/* Head */}
          <View style={{ position: 'absolute', top: s * 0.26, left: cx - headW / 2, width: headW, height: s * 0.5, borderRadius: headW * 0.45, backgroundColor: '#fde047' }} />
          <Eyes s={s} y={0.46} gap={0.12} eyeSize={0.09} />
          {/* Rosy cheeks */}
          <View style={{ position: 'absolute', top: s * 0.55, left: cx - s * 0.21, width: s * 0.11, height: s * 0.11, borderRadius: s * 0.055, backgroundColor: '#ef4444' }} />
          <View style={{ position: 'absolute', top: s * 0.55, left: cx + s * 0.1, width: s * 0.11, height: s * 0.11, borderRadius: s * 0.055, backgroundColor: '#ef4444' }} />
        </>
      );
    }

    case 'goku': {
      const headW = s * 0.44;
      return (
        <>
          {/* Orange Gi */}
          <View style={{ position: 'absolute', bottom: -s * 0.06, left: cx - s * 0.36, width: s * 0.72, height: s * 0.28, borderRadius: s * 0.2, backgroundColor: '#ea580c' }} />
          <View style={{ position: 'absolute', bottom: 0, left: cx - s * 0.1, width: s * 0.2, height: s * 0.2, borderRadius: s * 0.08, backgroundColor: '#1d4ed8' }} />
          {/* Spiky hair */}
          <View style={{ position: 'absolute', top: s * 0.1, left: cx - s * 0.28, width: s * 0.56, height: s * 0.36, borderRadius: s * 0.12, backgroundColor: '#09090b', transform: [{ rotate: '15deg' }] }} />
          <View style={{ position: 'absolute', top: s * 0.1, left: cx - s * 0.28, width: s * 0.56, height: s * 0.36, borderRadius: s * 0.12, backgroundColor: '#09090b', transform: [{ rotate: '-20deg' }] }} />
          {/* Face */}
          <View style={{ position: 'absolute', top: s * 0.28, left: cx - headW / 2, width: headW, height: s * 0.46, borderRadius: headW * 0.42, backgroundColor: '#f3c6a5' }} />
          <Eyes s={s} y={0.48} gap={0.095} eyeSize={0.075} />
        </>
      );
    }

    case 'finn': {
      const hoodW = s * 0.54;
      return (
        <>
          {/* Blue tunic */}
          <View style={{ position: 'absolute', bottom: -s * 0.06, left: cx - s * 0.34, width: s * 0.68, height: s * 0.26, borderRadius: s * 0.2, backgroundColor: '#2563eb' }} />
          {/* Bear ears */}
          <View style={{ position: 'absolute', top: s * 0.14, left: cx - s * 0.24, width: s * 0.14, height: s * 0.14, borderRadius: s * 0.07, backgroundColor: '#ffffff' }} />
          <View style={{ position: 'absolute', top: s * 0.14, left: cx + s * 0.1, width: s * 0.14, height: s * 0.14, borderRadius: s * 0.07, backgroundColor: '#ffffff' }} />
          {/* White hood */}
          <View style={{ position: 'absolute', top: s * 0.2, left: cx - hoodW / 2, width: hoodW, height: s * 0.54, borderRadius: hoodW * 0.46, backgroundColor: '#ffffff' }} />
          {/* Face cutout */}
          <View style={{ position: 'absolute', top: s * 0.3, left: cx - s * 0.18, width: s * 0.36, height: s * 0.34, borderRadius: s * 0.16, backgroundColor: '#fed7aa' }} />
          <Eyes s={s} y={0.45} gap={0.08} eyeSize={0.06} />
        </>
      );
    }

    case 'vader': {
      const headW = s * 0.54;
      return (
        <>
          {/* Flared Helmet */}
          <View style={{ position: 'absolute', top: s * 0.16, left: cx - headW / 2, width: headW, height: s * 0.64, borderTopLeftRadius: s * 0.26, borderTopRightRadius: s * 0.26, borderBottomLeftRadius: s * 0.1, borderBottomRightRadius: s * 0.1, backgroundColor: '#09090b', borderWidth: Math.max(1, s * 0.02), borderColor: '#3f3f46' }} />
          {/* Eye lenses */}
          <View style={{ position: 'absolute', top: s * 0.39, left: cx - s * 0.17, width: s * 0.13, height: s * 0.09, borderRadius: s * 0.04, backgroundColor: '#27272a' }} />
          <View style={{ position: 'absolute', top: s * 0.39, left: cx + s * 0.04, width: s * 0.13, height: s * 0.09, borderRadius: s * 0.04, backgroundColor: '#27272a' }} />
          {/* Breathing Grille */}
          <View style={{ position: 'absolute', top: s * 0.55, left: cx - s * 0.11, width: s * 0.22, height: s * 0.16, borderRadius: s * 0.05, backgroundColor: '#3f3f46' }} />
        </>
      );
    }

    case 'joker': {
      const headW = s * 0.44;
      return (
        <>
          <View style={{ position: 'absolute', bottom: -s * 0.06, left: cx - s * 0.35, width: s * 0.7, height: s * 0.28, borderRadius: s * 0.2, backgroundColor: '#6b21a8' }} />
          {/* Green hair */}
          <View style={{ position: 'absolute', top: s * 0.15, left: cx - s * 0.24, width: s * 0.48, height: s * 0.24, borderTopLeftRadius: s * 0.2, borderTopRightRadius: s * 0.2, backgroundColor: '#22c55e' }} />
          {/* White face */}
          <View style={{ position: 'absolute', top: s * 0.26, left: cx - headW / 2, width: headW, height: s * 0.49, borderRadius: headW * 0.42, backgroundColor: '#f8fafc' }} />
          <Eyes s={s} y={0.44} gap={0.095} eyeSize={0.08} />
          {/* Crimson smile */}
          <View style={{ position: 'absolute', top: s * 0.58, left: cx - s * 0.13, width: s * 0.26, height: s * 0.08, borderBottomLeftRadius: s * 0.12, borderBottomRightRadius: s * 0.12, backgroundColor: '#dc2626' }} />
        </>
      );
    }

    case 'neo':
    default: {
      const headW = s * 0.44;
      return (
        <>
          {/* Black trench collar */}
          <View style={{ position: 'absolute', bottom: -s * 0.06, left: cx - s * 0.35, width: s * 0.7, height: s * 0.28, borderRadius: s * 0.2, backgroundColor: '#18181b' }} />
          <View style={{ position: 'absolute', top: s * 0.18, left: cx - s * 0.23, width: s * 0.46, height: s * 0.2, borderTopLeftRadius: s * 0.2, borderTopRightRadius: s * 0.2, backgroundColor: '#09090b' }} />
          <View style={{ position: 'absolute', top: s * 0.26, left: cx - headW / 2, width: headW, height: s * 0.49, borderRadius: headW * 0.44, backgroundColor: '#f3c6a5' }} />
          {/* Sleek Matrix sunglasses */}
          <View style={{ position: 'absolute', top: s * 0.43, left: cx - s * 0.19, width: s * 0.16, height: s * 0.075, borderRadius: s * 0.02, backgroundColor: '#09090b' }} />
          <View style={{ position: 'absolute', top: s * 0.43, left: cx + s * 0.03, width: s * 0.16, height: s * 0.075, borderRadius: s * 0.02, backgroundColor: '#09090b' }} />
          <View style={{ position: 'absolute', top: s * 0.45, left: cx - s * 0.03, width: s * 0.06, height: Math.max(1.5, s * 0.02), backgroundColor: '#09090b' }} />
        </>
      );
    }
  }
}

export function ProfileAvatar({
  avatarId,
  size = 64,
  isKids = false,
  isLocked = false,
  selected = false,
  rounded = 'squircle',
}: ProfileAvatarProps) {
  const avatar = getCharacterAvatar(avatarId);
  const radius = rounded === 'circle' ? size / 2 : Math.round(size * 0.28);

  return (
    <View style={{ width: size, height: size, position: 'relative' }}>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: avatar.bgColor,
          overflow: 'hidden',
          borderWidth: selected ? Math.max(2, Math.round(size * 0.045)) : 1,
          borderColor: selected ? '#ffffff' : 'rgba(255,255,255,0.14)',
        }}
      >
        <CharacterArtwork avatarId={avatar.id} size={size} />
      </View>

      {isKids && size >= 44 ? (
        <View
          style={{
            position: 'absolute',
            bottom: -4,
            alignSelf: 'center',
            backgroundColor: '#0284c7',
            paddingHorizontal: 6,
            paddingVertical: 1.5,
            borderRadius: 999,
            borderWidth: 1.5,
            borderColor: '#0a0a0a',
          }}
        >
          <Text style={{ color: '#ffffff', fontSize: Math.max(8, Math.round(size * 0.13)), fontWeight: '700' }}>
            KIDS
          </Text>
        </View>
      ) : null}

      {isLocked && size >= 44 ? (
        <View
          style={{
            position: 'absolute',
            top: -3,
            right: -3,
            width: Math.max(18, Math.round(size * 0.28)),
            height: Math.max(18, Math.round(size * 0.28)),
            borderRadius: 999,
            backgroundColor: '#18181b',
            borderWidth: 1.5,
            borderColor: '#3f3f46',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <MaterialIcons name="lock" size={Math.max(10, Math.round(size * 0.16))} color="#f4f4f5" />
        </View>
      ) : null}
    </View>
  );
}
