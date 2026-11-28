import { ImageResponse } from 'next/og';

export const alt = 'QuickDrop — Temporary Text & File Sharing';
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: '#F4F5F7',
          padding: 72,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 20,
          }}
        >
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: 16,
              backgroundColor: '#111827',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
            }}
          >
            <div
              style={{
                width: 7,
                height: 20,
                backgroundColor: '#FFFFFF',
                borderRadius: 4,
              }}
            />
            <div
              style={{
                width: 26,
                height: 6,
                backgroundColor: '#14B8A6',
                borderRadius: 3,
              }}
            />
          </div>
          <span
            style={{
              fontSize: 40,
              fontWeight: 700,
              color: '#111827',
              letterSpacing: '-0.02em',
            }}
          >
            QuickDrop
          </span>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 20,
            maxWidth: 920,
          }}
        >
          <span
            style={{
              fontSize: 64,
              fontWeight: 700,
              lineHeight: 1.12,
              color: '#111827',
              letterSpacing: '-0.03em',
            }}
          >
            Temporary text and file sharing via 6-digit code
          </span>
          <span
            style={{
              fontSize: 28,
              color: '#4B5563',
              lineHeight: 1.4,
            }}
          >
            Up to 10 MB at original quality · Pause anytime · Auto-deletes on expiry
          </span>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderTop: '2px solid #E5E7EB',
            paddingTop: 28,
            fontSize: 24,
            color: '#0F766E',
            fontWeight: 600,
          }}
        >
          <span>quickdrop-hazel.vercel.app</span>
          <span style={{ color: '#6B7280', fontWeight: 500 }}>
            Sender · Receiver · History
          </span>
        </div>
      </div>
    ),
    { ...size },
  );
}
