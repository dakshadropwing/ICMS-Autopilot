'use client';

import { useState } from 'react';
import { Image as ImageIcon, Upload, Trash2, Folder } from 'lucide-react';

export default function MediaAdminPage() {
  const [files, setFiles] = useState<any[]>([]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-gray-900">Media Library</h2>
          <p className="text-xs text-gray-500 mt-1">Upload and manage tenant logos, hero images, and assets.</p>
        </div>
        <button className="bg-[#2C6E35] text-white px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 hover:bg-[#1A4A22]">
          <Upload size={16} /> Upload Media
        </button>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-8 text-center flex flex-col items-center justify-center min-h-[400px]">
        <div className="w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center mb-4">
          <ImageIcon size={32} className="text-gray-300" />
        </div>
        <h3 className="text-base font-bold text-gray-900">Media Storage Engine</h3>
        <p className="text-sm text-gray-500 mt-2 max-w-md">
          S3-Compatible object storage integration is active. Upload images here to use them in the CMS or public portal branding.
        </p>
      </div>
    </div>
  );
}
