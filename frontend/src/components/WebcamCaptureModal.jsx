import { useEffect, useRef, useState } from 'react';
import { Camera, Check, RefreshCw, X } from 'lucide-react';

export function WebcamCaptureModal({ leafSide, onCapture, onClose }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [error, setError] = useState('');
  const [previewBlob, setPreviewBlob] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');

  useEffect(() => {
    let active = true;
    async function startCamera() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 1600 }, height: { ideal: 1200 } },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch (err) {
        setError(
          err?.message || 'Unable to access webcam. Please check browser camera permissions or upload an image file.',
        );
      }
    }
    startCamera();

    return () => {
      active = false;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, []);

  function snapFrame() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setPreviewBlob(blob);
        setPreviewUrl(URL.createObjectURL(blob));
      },
      'image/jpeg',
      0.95,
    );
  }

  function confirmSnap() {
    if (!previewBlob) return;
    const file = new File([previewBlob], `webcam_${leafSide}_${Date.now()}.jpg`, {
      type: 'image/jpeg',
    });
    onCapture(file);
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        style={{ maxWidth: 680 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="card-header">
          <h3 className="card-title">
            <Camera size={18} />
            Capture {leafSide === 'upper' ? 'Upper (Adaxial)' : 'Lower (Abaxial)'} Surface
          </h3>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {error ? (
          <div className="banner banner-error">{error}</div>
        ) : (
          <div
            style={{
              background: '#0e1410',
              borderRadius: 10,
              overflow: 'hidden',
              marginBottom: 14,
              aspectRatio: '4 / 3',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {previewUrl ? (
              <img
                src={previewUrl}
                alt="Captured frame preview"
                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
              />
            ) : (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
              />
            )}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          {!error && !previewUrl && (
            <button className="btn btn-primary" onClick={snapFrame}>
              <Camera size={15} />
              Take Photo
            </button>
          )}
          {previewUrl && (
            <>
              <button
                className="btn btn-secondary"
                onClick={() => {
                  URL.revokeObjectURL(previewUrl);
                  setPreviewBlob(null);
                  setPreviewUrl('');
                }}
              >
                <RefreshCw size={15} />
                Retake
              </button>
              <button className="btn btn-primary" onClick={confirmSnap}>
                <Check size={15} />
                Use Photo
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
