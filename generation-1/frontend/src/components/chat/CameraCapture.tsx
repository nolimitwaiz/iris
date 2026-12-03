'use client';
import { useRef, useState } from 'react';
import { Camera, X, Send, FileText } from 'lucide-react';
import { cn } from '@/lib/utils';

interface Props {
  onCapture: (base64: string, mimeType: string) => void;
  onClose: () => void;
}

export function CameraCapture({ onCapture, onClose }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState('image/jpeg');

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setMimeType(file.type);
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      setPreview(result);
    };
    reader.readAsDataURL(file);
  };

  const send = () => {
    if (preview) {
      // Extract base64 data after the data:mime;base64, prefix
      const base64 = preview.split(',')[1];
      onCapture(base64, mimeType);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-background/95 backdrop-blur-md flex flex-col items-center justify-center animate-in fade-in duration-200">
      <button onClick={onClose} className="absolute top-14 right-6 w-10 h-10 rounded-full bg-foreground/5 flex items-center justify-center">
        <X className="w-5 h-5 text-foreground/40" />
      </button>

      {!preview ? (
        <div className="flex flex-col items-center gap-6">
          <p className="text-sm text-foreground/50">Take a photo or choose a file</p>
          <div className="flex gap-4">
            <button
              onClick={() => { fileRef.current?.setAttribute('capture', 'environment'); fileRef.current?.click(); }}
              className="w-20 h-20 rounded-2xl bg-primary/10 flex flex-col items-center justify-center gap-1 active:scale-95 transition-transform"
            >
              <Camera className="w-7 h-7 text-primary" />
              <span className="text-[10px] text-primary font-medium">Camera</span>
            </button>
            <button
              onClick={() => { fileRef.current?.removeAttribute('capture'); fileRef.current?.click(); }}
              className="w-20 h-20 rounded-2xl bg-foreground/5 flex flex-col items-center justify-center gap-1 active:scale-95 transition-transform"
            >
              <FileText className="w-7 h-7 text-foreground/40" />
              <span className="text-[10px] text-foreground/40 font-medium">File</span>
            </button>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*,application/pdf"
            onChange={handleFile}
            className="hidden"
          />
        </div>
      ) : (
        <div className="flex flex-col items-center gap-4 px-6 w-full max-w-sm">
          {mimeType.startsWith('image/') ? (
            <img src={preview} alt="Captured" className="w-full max-h-[50vh] object-contain rounded-2xl" />
          ) : (
            <div className="w-full p-6 rounded-2xl bg-foreground/5 text-center">
              <FileText className="w-12 h-12 text-foreground/30 mx-auto mb-2" />
              <p className="text-sm text-foreground/50">Document ready to send</p>
            </div>
          )}
          <div className="flex gap-3 w-full">
            <button onClick={() => setPreview(null)}
              className="flex-1 h-12 rounded-xl bg-foreground/5 text-sm font-medium active:scale-95 transition-transform">
              Retake
            </button>
            <button onClick={send}
              className="flex-1 h-12 rounded-xl bg-primary text-white text-sm font-medium flex items-center justify-center gap-2 active:scale-95 transition-transform">
              <Send className="w-4 h-4" /> Send to Iris
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
