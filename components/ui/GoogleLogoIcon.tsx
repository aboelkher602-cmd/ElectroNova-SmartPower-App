import React, { memo } from 'react';
import Svg, { Path } from 'react-native-svg';

export interface GoogleLogoIconProps {
  size?: number;
}

/**
 * Official multicolor Google "G" vector mark for Sign in with Google UI.
 */
export const GoogleLogoIcon = memo(function GoogleLogoIcon({
  size = 20,
}: GoogleLogoIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        fill="#4285F4"
        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97z"
      />
      <Path
        fill="#34A853"
        d="M12 24c3.3 0 6.08-1.09 8.105-2.96l-3.88-3.05c-1.09.73-2.48 1.16-4.225 1.16-3.25 0-6.01-2.19-6.995-5.14H1.01v3.14C3.03 21.15 7.21 24 12 24z"
      />
      <Path
        fill="#FBBC05"
        d="M5.005 14.01c-.25-.73-.39-1.52-.39-2.34s.14-1.61.39-2.34V6.19H1.01C.37 7.47 0 8.91 0 11.67s.37 4.2 1.01 5.48l3.995-3.14z"
      />
      <Path
        fill="#EA4335"
        d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.03 2.85 1.01 6.86l3.995 3.14C5.99 6.94 8.75 4.75 12 4.75z"
      />
    </Svg>
  );
});
