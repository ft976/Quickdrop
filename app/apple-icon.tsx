import { ImageResponse } from 'next/og';

export const size = {
  width: 180,
  height: 180,
};

export const contentType = 'image/png';

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#111827',
          borderRadius: 40,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
          }}
        >
          <div
            style={{
              width: 16,
              height: 54,
              backgroundColor: '#FFFFFF',
              borderRadius: 8,
            }}
          />
          <div
            style={{
              width: 72,
              height: 14,
              backgroundColor: '#14B8A6',
              borderRadius: 7,
            }}
          />
        </div>
      </div>
    ),
    { ...size },
  );
}
