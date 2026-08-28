'use client';

import React, { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { Save, Shield, Bell, User, Key } from 'lucide-react';

export default function SettingsSection() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('profile');

  const [profile, setProfile] = useState({
    full_name: user?.full_name || '',
    phone: user?.phone || '',
  });

  const [password, setPassword] = useState({
    current: '',
    new: '',
    confirm: '',
  });

  const handleProfileSave = (e: React.FormEvent) => {
    e.preventDefault();
    alert('Profile updated successfully (Mock)');
  };

  const handlePasswordSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (password.new !== password.confirm) {
      alert('Passwords do not match');
      return;
    }
    alert('Password updated successfully (Mock)');
  };

  return (
    <div className="max-w-5xl mx-auto flex flex-col md:flex-row gap-8">
      {/* Sidebar Navigation */}
      <div className="w-full md:w-64 shrink-0 space-y-1">
        <button 
          onClick={() => setActiveTab('profile')}
          className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-bold text-sm transition-colors ${
            activeTab === 'profile' ? 'bg-blue-50 text-blue-700' : 'text-gray-600 hover:bg-gray-50'
          }`}
        >
          <User size={18} /> My Profile
        </button>
        <button 
          onClick={() => setActiveTab('security')}
          className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-bold text-sm transition-colors ${
            activeTab === 'security' ? 'bg-blue-50 text-blue-700' : 'text-gray-600 hover:bg-gray-50'
          }`}
        >
          <Shield size={18} /> Security
        </button>
        <button 
          onClick={() => setActiveTab('notifications')}
          className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-bold text-sm transition-colors ${
            activeTab === 'notifications' ? 'bg-blue-50 text-blue-700' : 'text-gray-600 hover:bg-gray-50'
          }`}
        >
          <Bell size={18} /> Notifications
        </button>
        <button 
          onClick={() => setActiveTab('api')}
          className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-bold text-sm transition-colors ${
            activeTab === 'api' ? 'bg-blue-50 text-blue-700' : 'text-gray-600 hover:bg-gray-50'
          }`}
        >
          <Key size={18} /> API Keys
        </button>
      </div>

      {/* Content Area */}
      <div className="flex-1">
        {activeTab === 'profile' && (
          <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-8">
            <h3 className="text-xl font-bold text-gray-900 mb-6 border-b pb-4">Profile Settings</h3>
            <form onSubmit={handleProfileSave} className="space-y-6 max-w-md">
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-2">Email Address (Read-Only)</label>
                <input type="email" value={user?.email || ''} readOnly className="w-full px-4 py-3 bg-gray-50 border rounded-xl text-gray-500 cursor-not-allowed" />
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-2">Full Name</label>
                <input type="text" value={profile.full_name} onChange={e => setProfile({...profile, full_name: e.target.value})} className="w-full px-4 py-3 border rounded-xl focus:ring-2 focus:ring-blue-500 outline-none" />
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-2">Phone Number</label>
                <input type="text" value={profile.phone} onChange={e => setProfile({...profile, phone: e.target.value})} className="w-full px-4 py-3 border rounded-xl focus:ring-2 focus:ring-blue-500 outline-none" />
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-2">Role</label>
                <div className="px-4 py-3 bg-blue-50 text-blue-700 rounded-xl font-bold capitalize inline-block">
                  {user?.role || 'Admin'}
                </div>
              </div>
              <div className="pt-4 border-t">
                <button type="submit" className="flex items-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl">
                  <Save size={18} /> Save Changes
                </button>
              </div>
            </form>
          </div>
        )}

        {activeTab === 'security' && (
          <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-8">
            <h3 className="text-xl font-bold text-gray-900 mb-6 border-b pb-4">Change Password</h3>
            <form onSubmit={handlePasswordSave} className="space-y-6 max-w-md">
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-2">Current Password</label>
                <input type="password" required value={password.current} onChange={e => setPassword({...password, current: e.target.value})} className="w-full px-4 py-3 border rounded-xl focus:ring-2 focus:ring-blue-500 outline-none" />
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-2">New Password</label>
                <input type="password" required value={password.new} onChange={e => setPassword({...password, new: e.target.value})} className="w-full px-4 py-3 border rounded-xl focus:ring-2 focus:ring-blue-500 outline-none" />
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-2">Confirm New Password</label>
                <input type="password" required value={password.confirm} onChange={e => setPassword({...password, confirm: e.target.value})} className="w-full px-4 py-3 border rounded-xl focus:ring-2 focus:ring-blue-500 outline-none" />
              </div>
              <div className="pt-4 border-t">
                <button type="submit" className="flex items-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl">
                  <Shield size={18} /> Update Password
                </button>
              </div>
            </form>
          </div>
        )}

        {activeTab === 'notifications' && (
          <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-8">
            <h3 className="text-xl font-bold text-gray-900 mb-6 border-b pb-4">Notification Preferences</h3>
            <div className="space-y-6">
              {[
                { title: 'Email Alerts for New Bookings', desc: 'Receive an email whenever a customer creates a new shipment.' },
                { title: 'Daily Revenue Reports', desc: 'Get a summary of daily transactions sent to your email.' },
                { title: 'System Error Alerts', desc: 'Notify me immediately if background jobs fail.' },
              ].map((n, i) => (
                <div key={i} className="flex items-center justify-between">
                  <div>
                    <div className="font-bold text-gray-900">{n.title}</div>
                    <div className="text-sm text-gray-500 mt-1">{n.desc}</div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input type="checkbox" className="sr-only peer" defaultChecked={i !== 2} />
                    <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                  </label>
                </div>
              ))}
            </div>
            <div className="pt-8 border-t mt-8">
              <button className="flex items-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl">
                <Save size={18} /> Save Preferences
              </button>
            </div>
          </div>
        )}

        {activeTab === 'api' && (
          <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-8">
            <h3 className="text-xl font-bold text-gray-900 mb-6 border-b pb-4">API Configuration</h3>
            <div className="space-y-6">
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-2">Live API Key</label>
                <div className="flex gap-2">
                  <input type="text" readOnly value="sk_live_XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX" className="w-full px-4 py-3 bg-gray-50 border rounded-xl text-gray-500 font-mono text-sm" />
                  <button className="px-6 py-3 bg-gray-100 text-gray-700 font-bold rounded-xl hover:bg-gray-200">Copy</button>
                </div>
              </div>
              <div className="pt-4 border-t">
                <button className="text-red-600 font-bold hover:underline">Revoke Key and Generate New</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
