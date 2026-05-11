import React from 'react';
import { View, StyleSheet } from 'react-native';
import { colors } from './index';

interface IconProps {
  size?: number;
  color?: string;
}

export const ChevronRightIcon = ({ size = 20, color = colors.textMuted }: IconProps) => (
  <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <View
      style={{
        width: size * 0.4,
        height: size * 0.4,
        borderRightWidth: 2,
        borderBottomWidth: 2,
        borderColor: color,
        transform: [{ rotate: '-45deg' }],
        marginLeft: -size * 0.1,
      }}
    />
  </View>
);

export const ChevronLeftIcon = ({ size = 20, color = colors.textMuted }: IconProps) => (
  <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <View
      style={{
        width: size * 0.4,
        height: size * 0.4,
        borderLeftWidth: 2,
        borderBottomWidth: 2,
        borderColor: color,
        transform: [{ rotate: '45deg' }],
        marginRight: -size * 0.1,
      }}
    />
  </View>
);

export const PlusIcon = ({ size = 20, color = colors.textInverse }: IconProps) => (
  <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <View style={{ width: size * 0.6, height: 2, backgroundColor: color, position: 'absolute' }} />
    <View style={{ width: 2, height: size * 0.6, backgroundColor: color, position: 'absolute' }} />
  </View>
);

export const SearchIcon = ({ size = 18, color = colors.textMuted }: IconProps) => (
  <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <View
      style={{
        width: size * 0.55,
        height: size * 0.55,
        borderRadius: size * 0.3,
        borderWidth: 2,
        borderColor: color,
        marginTop: -size * 0.1,
        marginLeft: -size * 0.1,
      }}
    />
    <View
      style={{
        width: 2,
        height: size * 0.3,
        backgroundColor: color,
        position: 'absolute',
        bottom: size * 0.05,
        right: size * 0.15,
        transform: [{ rotate: '45deg' }],
      }}
    />
  </View>
);

export const SendIcon = ({ size = 20, color = colors.textInverse }: IconProps) => (
  <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <View
      style={{
        width: 0,
        height: 0,
        borderLeftWidth: size * 0.5,
        borderTopWidth: size * 0.25,
        borderBottomWidth: size * 0.25,
        borderLeftColor: color,
        borderTopColor: 'transparent',
        borderBottomColor: 'transparent',
        marginLeft: size * 0.1,
      }}
    />
  </View>
);

export const MenuIcon = ({ size = 20, color = colors.textPrimary }: IconProps) => (
  <View style={{ width: size, height: size, justifyContent: 'center', gap: size * 0.18 }}>
    <View style={{ height: 2, backgroundColor: color, borderRadius: 1 }} />
    <View style={{ height: 2, backgroundColor: color, borderRadius: 1 }} />
    <View style={{ height: 2, backgroundColor: color, borderRadius: 1 }} />
  </View>
);

export const CloseIcon = ({ size = 20, color = colors.textPrimary }: IconProps) => (
  <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <View
      style={{
        width: size * 0.7,
        height: 2,
        backgroundColor: color,
        position: 'absolute',
        transform: [{ rotate: '45deg' }],
      }}
    />
    <View
      style={{
        width: size * 0.7,
        height: 2,
        backgroundColor: color,
        position: 'absolute',
        transform: [{ rotate: '-45deg' }],
      }}
    />
  </View>
);

export const SettingsIcon = ({ size = 20, color = colors.textMuted }: IconProps) => (
  <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <View
      style={{
        width: size * 0.45,
        height: size * 0.45,
        borderRadius: size * 0.25,
        borderWidth: 2,
        borderColor: color,
      }}
    />
    {[0, 45, 90, 135].map((angle) => (
      <View
        key={angle}
        style={{
          position: 'absolute',
          width: size * 0.15,
          height: 2,
          backgroundColor: color,
          transform: [{ rotate: `${angle}deg` }, { translateX: size * 0.35 }],
        }}
      />
    ))}
  </View>
);

export const UserIcon = ({ size = 20, color = colors.textMuted }: IconProps) => (
  <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <View
      style={{
        width: size * 0.35,
        height: size * 0.35,
        borderRadius: size * 0.2,
        borderWidth: 1.5,
        borderColor: color,
        marginBottom: size * 0.05,
      }}
    />
    <View
      style={{
        width: size * 0.6,
        height: size * 0.25,
        borderTopLeftRadius: size * 0.3,
        borderTopRightRadius: size * 0.3,
        borderWidth: 1.5,
        borderBottomWidth: 0,
        borderColor: color,
      }}
    />
  </View>
);

export const BuildingIcon = ({ size = 20, color = colors.primary }: IconProps) => (
  <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'flex-end' }}>
    <View
      style={{
        width: size * 0.7,
        height: size * 0.85,
        borderWidth: 1.5,
        borderColor: color,
        borderRadius: 2,
        alignItems: 'center',
        paddingTop: size * 0.08,
      }}
    >
      <View style={{ flexDirection: 'row', gap: size * 0.08, marginBottom: size * 0.06 }}>
        <View style={{ width: size * 0.12, height: size * 0.1, backgroundColor: color, borderRadius: 1 }} />
        <View style={{ width: size * 0.12, height: size * 0.1, backgroundColor: color, borderRadius: 1 }} />
      </View>
      <View style={{ flexDirection: 'row', gap: size * 0.08, marginBottom: size * 0.06 }}>
        <View style={{ width: size * 0.12, height: size * 0.1, backgroundColor: color, borderRadius: 1 }} />
        <View style={{ width: size * 0.12, height: size * 0.1, backgroundColor: color, borderRadius: 1 }} />
      </View>
      <View style={{ flexDirection: 'row', gap: size * 0.08, marginBottom: size * 0.06 }}>
        <View style={{ width: size * 0.12, height: size * 0.1, backgroundColor: color, borderRadius: 1 }} />
        <View style={{ width: size * 0.12, height: size * 0.1, backgroundColor: color, borderRadius: 1 }} />
      </View>
      <View
        style={{
          width: size * 0.18,
          height: size * 0.2,
          borderWidth: 1.5,
          borderBottomWidth: 0,
          borderColor: color,
          borderTopLeftRadius: 2,
          borderTopRightRadius: 2,
          position: 'absolute',
          bottom: 0,
        }}
      />
    </View>
  </View>
);

export const TicketIcon = ({ size = 20, color = colors.primary }: IconProps) => (
  <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <View
      style={{
        width: size * 0.85,
        height: size * 0.55,
        borderWidth: 1.5,
        borderColor: color,
        borderRadius: 3,
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <View style={{ flex: 1, paddingLeft: size * 0.08 }}>
        <View style={{ width: size * 0.25, height: 1.5, backgroundColor: color, marginBottom: size * 0.06 }} />
        <View style={{ width: size * 0.35, height: 1.5, backgroundColor: color }} />
      </View>
      <View
        style={{
          width: 1.5,
          height: size * 0.35,
          backgroundColor: color,
          marginRight: size * 0.1,
        }}
      />
      <View style={{ width: size * 0.15, marginRight: size * 0.05 }}>
        <View style={{ width: size * 0.1, height: 1.5, backgroundColor: color, marginBottom: 3 }} />
        <View style={{ width: size * 0.1, height: 1.5, backgroundColor: color }} />
      </View>
    </View>
    <View
      style={{
        position: 'absolute',
        left: size * 0.07,
        top: size * 0.35,
        width: size * 0.08,
        height: size * 0.08,
        borderRadius: size * 0.04,
        backgroundColor: colors.background,
        borderWidth: 1.5,
        borderColor: color,
      }}
    />
    <View
      style={{
        position: 'absolute',
        left: size * 0.07,
        bottom: size * 0.35,
        width: size * 0.08,
        height: size * 0.08,
        borderRadius: size * 0.04,
        backgroundColor: colors.background,
        borderWidth: 1.5,
        borderColor: color,
      }}
    />
  </View>
);

export const BrainIcon = ({ size = 20, color = colors.primary }: IconProps) => (
  <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <View
      style={{
        width: size * 0.75,
        height: size * 0.7,
        borderWidth: 1.5,
        borderColor: color,
        borderRadius: size * 0.35,
        flexDirection: 'row',
      }}
    >
      <View
        style={{
          flex: 1,
          borderRightWidth: 1,
          borderColor: color,
          alignItems: 'center',
          paddingTop: size * 0.12,
        }}
      >
        <View
          style={{
            width: size * 0.2,
            height: size * 0.15,
            borderWidth: 1,
            borderColor: color,
            borderRadius: size * 0.08,
            marginBottom: size * 0.05,
          }}
        />
        <View
          style={{
            width: size * 0.18,
            height: size * 0.12,
            borderWidth: 1,
            borderColor: color,
            borderRadius: size * 0.06,
          }}
        />
      </View>
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          paddingTop: size * 0.12,
        }}
      >
        <View
          style={{
            width: size * 0.2,
            height: size * 0.15,
            borderWidth: 1,
            borderColor: color,
            borderRadius: size * 0.08,
            marginBottom: size * 0.05,
          }}
        />
        <View
          style={{
            width: size * 0.18,
            height: size * 0.12,
            borderWidth: 1,
            borderColor: color,
            borderRadius: size * 0.06,
          }}
        />
      </View>
    </View>
    <View
      style={{
        position: 'absolute',
        bottom: size * 0.08,
        width: size * 0.15,
        height: size * 0.12,
        borderBottomWidth: 1.5,
        borderLeftWidth: 1.5,
        borderRightWidth: 1.5,
        borderColor: color,
        borderBottomLeftRadius: size * 0.1,
        borderBottomRightRadius: size * 0.1,
      }}
    />
  </View>
);

export const SparklesIcon = ({ size = 20, color = colors.primary }: IconProps) => (
  <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <View
      style={{
        width: size * 0.5,
        height: size * 0.5,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <View style={{ width: 2, height: size * 0.5, backgroundColor: color, position: 'absolute' }} />
      <View style={{ width: size * 0.5, height: 2, backgroundColor: color, position: 'absolute' }} />
      <View
        style={{
          width: 2,
          height: size * 0.35,
          backgroundColor: color,
          position: 'absolute',
          transform: [{ rotate: '45deg' }],
        }}
      />
      <View
        style={{
          width: 2,
          height: size * 0.35,
          backgroundColor: color,
          position: 'absolute',
          transform: [{ rotate: '-45deg' }],
        }}
      />
    </View>
    <View
      style={{
        position: 'absolute',
        top: size * 0.1,
        right: size * 0.15,
        width: size * 0.2,
        height: size * 0.2,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <View style={{ width: 1.5, height: size * 0.2, backgroundColor: color, position: 'absolute' }} />
      <View style={{ width: size * 0.2, height: 1.5, backgroundColor: color, position: 'absolute' }} />
    </View>
    <View
      style={{
        position: 'absolute',
        bottom: size * 0.1,
        left: size * 0.1,
        width: size * 0.15,
        height: size * 0.15,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <View style={{ width: 1, height: size * 0.15, backgroundColor: color, position: 'absolute' }} />
      <View style={{ width: size * 0.15, height: 1, backgroundColor: color, position: 'absolute' }} />
    </View>
  </View>
);

export const RefreshIcon = ({ size = 20, color = colors.textMuted }: IconProps) => (
  <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <View
      style={{
        width: size * 0.65,
        height: size * 0.65,
        borderWidth: 2,
        borderColor: color,
        borderRadius: size * 0.35,
        borderRightColor: 'transparent',
        transform: [{ rotate: '45deg' }],
      }}
    />
    <View
      style={{
        position: 'absolute',
        top: size * 0.12,
        right: size * 0.22,
        width: 0,
        height: 0,
        borderLeftWidth: size * 0.12,
        borderTopWidth: size * 0.08,
        borderBottomWidth: size * 0.08,
        borderLeftColor: color,
        borderTopColor: 'transparent',
        borderBottomColor: 'transparent',
        transform: [{ rotate: '-45deg' }],
      }}
    />
  </View>
);

export const LogoutIcon = ({ size = 20, color = colors.textMuted }: IconProps) => (
  <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <View
      style={{
        width: size * 0.5,
        height: size * 0.65,
        borderWidth: 1.5,
        borderRightWidth: 0,
        borderColor: color,
        borderTopLeftRadius: 3,
        borderBottomLeftRadius: 3,
        marginLeft: -size * 0.1,
      }}
    />
    <View
      style={{
        position: 'absolute',
        right: size * 0.1,
        width: size * 0.4,
        height: 1.5,
        backgroundColor: color,
      }}
    />
    <View
      style={{
        position: 'absolute',
        right: size * 0.1,
        width: 0,
        height: 0,
        borderLeftWidth: size * 0.15,
        borderTopWidth: size * 0.1,
        borderBottomWidth: size * 0.1,
        borderLeftColor: color,
        borderTopColor: 'transparent',
        borderBottomColor: 'transparent',
      }}
    />
  </View>
);

export const StopIcon = ({ size = 20, color = colors.error }: IconProps) => (
  <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <View
      style={{
        width: size * 0.5,
        height: size * 0.5,
        backgroundColor: color,
        borderRadius: 2,
      }}
    />
  </View>
);

export const CheckCircleIcon = ({ size = 20, color = colors.success }: IconProps) => (
  <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <View
      style={{
        width: size * 0.8,
        height: size * 0.8,
        borderRadius: size * 0.4,
        borderWidth: 1.5,
        borderColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <View
        style={{
          width: size * 0.35,
          height: size * 0.2,
          borderLeftWidth: 2,
          borderBottomWidth: 2,
          borderColor: color,
          transform: [{ rotate: '-45deg' }],
          marginTop: -size * 0.05,
        }}
      />
    </View>
  </View>
);

export const ClipboardCheckIcon = ({ size = 20, color = colors.primary }: IconProps) => (
  <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <View
      style={{
        width: size * 0.7,
        height: size * 0.85,
        borderWidth: 1.5,
        borderColor: color,
        borderRadius: 3,
        marginTop: size * 0.08,
      }}
    />
    <View
      style={{
        position: 'absolute',
        top: 0,
        width: size * 0.35,
        height: size * 0.15,
        backgroundColor: color,
        borderRadius: 2,
      }}
    />
    <View
      style={{
        position: 'absolute',
        width: size * 0.3,
        height: size * 0.18,
        borderLeftWidth: 2,
        borderBottomWidth: 2,
        borderColor: color,
        transform: [{ rotate: '-45deg' }],
        marginTop: size * 0.15,
      }}
    />
  </View>
);

export const XCircleIcon = ({ size = 20, color = colors.error }: IconProps) => (
  <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <View
      style={{
        width: size * 0.8,
        height: size * 0.8,
        borderRadius: size * 0.4,
        borderWidth: 1.5,
        borderColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <View
        style={{
          width: size * 0.35,
          height: 2,
          backgroundColor: color,
          position: 'absolute',
          transform: [{ rotate: '45deg' }],
        }}
      />
      <View
        style={{
          width: size * 0.35,
          height: 2,
          backgroundColor: color,
          position: 'absolute',
          transform: [{ rotate: '-45deg' }],
        }}
      />
    </View>
  </View>
);

export const ClockIcon = ({ size = 20, color = colors.warning }: IconProps) => (
  <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <View
      style={{
        width: size * 0.8,
        height: size * 0.8,
        borderRadius: size * 0.4,
        borderWidth: 1.5,
        borderColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <View
        style={{
          width: 1.5,
          height: size * 0.25,
          backgroundColor: color,
          position: 'absolute',
          top: size * 0.12,
        }}
      />
      <View
        style={{
          width: size * 0.18,
          height: 1.5,
          backgroundColor: color,
          position: 'absolute',
          left: size * 0.4,
          top: size * 0.35,
          transform: [{ rotate: '30deg' }],
        }}
      />
    </View>
  </View>
);

export const FileTextIcon = ({ size = 20, color = colors.textMuted }: IconProps) => (
  <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <View
      style={{
        width: size * 0.65,
        height: size * 0.85,
        borderWidth: 1.5,
        borderColor: color,
        borderRadius: 2,
        paddingTop: size * 0.15,
        paddingHorizontal: size * 0.08,
      }}
    >
      <View style={{ width: '100%', height: 1.5, backgroundColor: color, marginBottom: size * 0.1 }} />
      <View style={{ width: '70%', height: 1.5, backgroundColor: color, marginBottom: size * 0.1 }} />
      <View style={{ width: '85%', height: 1.5, backgroundColor: color }} />
    </View>
  </View>
);

export const HistoryIcon = ({ size = 20, color = colors.textMuted }: IconProps) => (
  <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <View
      style={{
        width: size * 0.7,
        height: size * 0.7,
        borderRadius: size * 0.35,
        borderWidth: 1.5,
        borderColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    />
    <View
      style={{
        position: 'absolute',
        width: 1.5,
        height: size * 0.22,
        backgroundColor: color,
        top: size * 0.18,
      }}
    />
    <View
      style={{
        position: 'absolute',
        width: size * 0.15,
        height: 1.5,
        backgroundColor: color,
        top: size * 0.38,
        left: size * 0.48,
      }}
    />
    <View
      style={{
        position: 'absolute',
        left: size * 0.05,
        top: size * 0.35,
        width: 0,
        height: 0,
        borderRightWidth: size * 0.12,
        borderTopWidth: size * 0.08,
        borderBottomWidth: size * 0.08,
        borderRightColor: color,
        borderTopColor: 'transparent',
        borderBottomColor: 'transparent',
      }}
    />
  </View>
);

export const CommentIcon = ({ size = 20, color = colors.textMuted }: IconProps) => (
  <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <View
      style={{
        width: size * 0.8,
        height: size * 0.6,
        borderWidth: 1.5,
        borderColor: color,
        borderRadius: size * 0.1,
        marginTop: -size * 0.05,
      }}
    />
    <View
      style={{
        position: 'absolute',
        bottom: size * 0.12,
        left: size * 0.2,
        width: 0,
        height: 0,
        borderTopWidth: size * 0.15,
        borderRightWidth: size * 0.12,
        borderTopColor: color,
        borderRightColor: 'transparent',
      }}
    />
  </View>
);

export const UndoIcon = ({ size = 20, color = colors.warning }: IconProps) => (
  <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <View
      style={{
        width: size * 0.6,
        height: size * 0.6,
        borderWidth: 2,
        borderColor: color,
        borderRadius: size * 0.3,
        borderLeftColor: 'transparent',
        borderBottomColor: 'transparent',
        transform: [{ rotate: '-45deg' }],
      }}
    />
    <View
      style={{
        position: 'absolute',
        left: size * 0.12,
        top: size * 0.25,
        width: 0,
        height: 0,
        borderRightWidth: size * 0.15,
        borderTopWidth: size * 0.1,
        borderBottomWidth: size * 0.1,
        borderRightColor: color,
        borderTopColor: 'transparent',
        borderBottomColor: 'transparent',
      }}
    />
  </View>
);

export const HomeIcon = ({ size = 20, color = colors.primary }: IconProps) => (
  <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'flex-end' }}>
    <View
      style={{
        width: 0,
        height: 0,
        borderLeftWidth: size * 0.45,
        borderRightWidth: size * 0.45,
        borderBottomWidth: size * 0.35,
        borderLeftColor: 'transparent',
        borderRightColor: 'transparent',
        borderBottomColor: color,
        position: 'absolute',
        top: 0,
      }}
    />
    <View
      style={{
        width: size * 0.7,
        height: size * 0.5,
        borderWidth: 1.5,
        borderTopWidth: 0,
        borderColor: color,
        borderBottomLeftRadius: 2,
        borderBottomRightRadius: 2,
        alignItems: 'center',
        justifyContent: 'flex-end',
      }}
    >
      <View
        style={{
          width: size * 0.22,
          height: size * 0.28,
          borderWidth: 1.5,
          borderBottomWidth: 0,
          borderColor: color,
          borderTopLeftRadius: 2,
          borderTopRightRadius: 2,
        }}
      />
    </View>
  </View>
);

export const ActivityIcon = ({ size = 20, color = colors.primary }: IconProps) => (
  <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <View
      style={{
        width: size * 0.8,
        height: size * 0.8,
        borderRadius: size * 0.4,
        borderWidth: 1.5,
        borderColor: color,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-end',
          height: size * 0.4,
          gap: size * 0.06,
        }}
      >
        <View style={{ width: size * 0.1, height: size * 0.15, backgroundColor: color, borderRadius: 1 }} />
        <View style={{ width: size * 0.1, height: size * 0.28, backgroundColor: color, borderRadius: 1 }} />
        <View style={{ width: size * 0.1, height: size * 0.2, backgroundColor: color, borderRadius: 1 }} />
        <View style={{ width: size * 0.1, height: size * 0.35, backgroundColor: color, borderRadius: 1 }} />
      </View>
    </View>
  </View>
);

export const CodeIcon = ({ size = 20, color = colors.primary }: IconProps) => (
  <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <View
      style={{
        width: size * 0.3,
        height: size * 0.5,
        position: 'absolute',
        left: size * 0.08,
      }}
    >
      <View
        style={{
          width: size * 0.25,
          height: size * 0.25,
          borderLeftWidth: 2,
          borderBottomWidth: 2,
          borderColor: color,
          transform: [{ rotate: '45deg' }],
          position: 'absolute',
          top: size * 0.12,
        }}
      />
    </View>
    <View
      style={{
        width: size * 0.3,
        height: size * 0.5,
        position: 'absolute',
        right: size * 0.08,
      }}
    >
      <View
        style={{
          width: size * 0.25,
          height: size * 0.25,
          borderRightWidth: 2,
          borderTopWidth: 2,
          borderColor: color,
          transform: [{ rotate: '45deg' }],
          position: 'absolute',
          top: size * 0.12,
        }}
      />
    </View>
    <View
      style={{
        width: 2,
        height: size * 0.6,
        backgroundColor: color,
        transform: [{ rotate: '20deg' }],
      }}
    />
  </View>
);

export const FolderIcon = ({ size = 20, color = colors.primary }: IconProps) => (
  <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <View
      style={{
        width: size * 0.85,
        height: size * 0.65,
        borderWidth: 1.5,
        borderColor: color,
        borderRadius: 3,
        marginTop: size * 0.1,
      }}
    />
    <View
      style={{
        position: 'absolute',
        top: size * 0.1,
        left: size * 0.08,
        width: size * 0.35,
        height: size * 0.15,
        backgroundColor: color,
        borderTopLeftRadius: 2,
        borderTopRightRadius: 2,
      }}
    />
  </View>
);

export const TaskIcon = ({ size = 20, color = colors.primary }: IconProps) => (
  <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <View
      style={{
        width: size * 0.7,
        height: size * 0.85,
        borderWidth: 1.5,
        borderColor: color,
        borderRadius: 3,
      }}
    />
    <View
      style={{
        position: 'absolute',
        width: size * 0.35,
        height: 1.5,
        backgroundColor: color,
        top: size * 0.28,
      }}
    />
    <View
      style={{
        position: 'absolute',
        width: size * 0.35,
        height: 1.5,
        backgroundColor: color,
        top: size * 0.45,
      }}
    />
    <View
      style={{
        position: 'absolute',
        width: size * 0.35,
        height: 1.5,
        backgroundColor: color,
        top: size * 0.62,
      }}
    />
  </View>
);
