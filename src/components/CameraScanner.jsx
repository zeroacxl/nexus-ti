import { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader } from '@zxing/browser';
import { Camera, Image, ScanBarcode, X } from 'lucide-react';

export default function CameraScanner({ onDetected }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const videoRef = useRef(null);
  const controlsRef = useRef(null);
  const readerRef = useRef(null);
  const fileInputRef = useRef(null);
  const finishedRef = useRef(false);

  const stopCamera = () => {
    controlsRef.current?.stop();
    controlsRef.current = null;
    const stream = videoRef.current?.srcObject;
    stream?.getTracks?.().forEach(track => track.stop());
    if (videoRef.current) videoRef.current.srcObject = null;
  };

  const close = () => {
    stopCamera();
    setOpen(false);
    setError('');
  };

  const finish = result => {
    const code = result?.getText?.().trim();
    if (!code || finishedRef.current) return;
    finishedRef.current = true;
    stopCamera();
    setOpen(false);
    setError('');
    onDetected(code, 'camera-celular');
  };

  useEffect(() => {
    if (!open) return undefined;
    finishedRef.current = false;
    readerRef.current = new BrowserMultiFormatReader(undefined, {
      delayBetweenScanAttempts: 120,
      delayBetweenScanSuccess: 700,
    });

    let cancelled = false;
    const start = async () => {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) return;
      try {
        const controls = await readerRef.current.decodeFromConstraints(
          {
            audio: false,
            video: {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
          },
          videoRef.current,
          (result, scanError, controls) => {
            if (!result) return;
            controls.stop();
            finish(result);
          },
        );
        if (cancelled) controls.stop();
        else controlsRef.current = controls;
      } catch {
        if (!cancelled) setError('Não foi possível abrir a câmera ao vivo.');
      }
    };
    start();
    return () => {
      cancelled = true;
      stopCamera();
      readerRef.current = null;
    };
  }, [open]);

  const scanPhoto = async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const imageUrl = URL.createObjectURL(file);
    setError('');
    try {
      const image = new window.Image();
      image.src = imageUrl;
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = reject;
      });
      const scale = Math.min(1, 1800 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext('2d', { willReadFrequently: true });
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const reader = readerRef.current || new BrowserMultiFormatReader();
      let result;
      try {
        result = reader.decodeFromCanvas(canvas);
      } catch {
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
        for (let index = 0; index < pixels.data.length; index += 4) {
          const gray =
            pixels.data[index] * 0.299 +
            pixels.data[index + 1] * 0.587 +
            pixels.data[index + 2] * 0.114;
          const enhanced = gray > 145 ? 255 : 0;
          pixels.data[index] = enhanced;
          pixels.data[index + 1] = enhanced;
          pixels.data[index + 2] = enhanced;
        }
        context.putImageData(pixels, 0, 0);
        result = reader.decodeFromCanvas(canvas);
      }
      finish(result);
    } catch {
      setError('Código não encontrado. Aproxime a câmera e tente novamente.');
      setOpen(true);
    } finally {
      URL.revokeObjectURL(imageUrl);
    }
  };

  const openScanner = () => {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      fileInputRef.current?.click();
      return;
    }
    setOpen(true);
  };

  return (
    <>
      <input
        ref={fileInputRef}
        className="native-camera-input"
        type="file"
        accept="image/*"
        capture="environment"
        onChange={scanPhoto}
      />
      <button type="button" className="camera-scan-button" onClick={openScanner}>
        <Camera />
        Câmera
      </button>
      {open && (
        <div className="camera-scanner-overlay" role="dialog" aria-modal="true">
          <section className="camera-scanner">
            <header>
              <span>
                <ScanBarcode />
                <b>Escanear código</b>
              </span>
              <button type="button" onClick={close} aria-label="Fechar câmera">
                <X />
              </button>
            </header>
            <div className="camera-viewport">
              <video ref={videoRef} autoPlay muted playsInline />
              <i />
              {!window.isSecureContext && <span>Use o botão abaixo para fotografar o código.</span>}
            </div>
            {error && <p>{error}</p>}
            <button
              type="button"
              className="camera-photo-button"
              onClick={() => fileInputRef.current?.click()}
            >
              <Image />
              Fotografar código
            </button>
          </section>
        </div>
      )}
    </>
  );
}
