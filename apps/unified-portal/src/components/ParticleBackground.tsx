'use client';

import { useEffect, useRef } from 'react';

export default function ParticleBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;
    let particles: { x: number; y: number; z: number; size: number; speed: number; color: string }[] = [];
    const numParticles = 200;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', resize);
    resize();

    // Brand colors: refined green ramp, no harsh neon
    const colors = ['#2C6E35', '#1F7A3D', '#166534', '#86EFAC'];

    // Honor prefers-reduced-motion
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    const initParticles = () => {
      particles = [];
      for (let i = 0; i < numParticles; i++) {
        particles.push({
          x: (Math.random() - 0.5) * 2000,
          y: (Math.random() - 0.5) * 2000,
          z: Math.random() * 2000,
          size: Math.random() * 2 + 1,
          speed: Math.random() * 2 + 0.5,
          color: colors[Math.floor(Math.random() * colors.length)],
        });
      }
    };
    initParticles();

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      
      const centerX = canvas.width / 2;
      const centerY = canvas.height / 2;
      const fov = 300;

      for (let i = 0; i < numParticles; i++) {
        const p = particles[i];
        
        // Move particle towards the viewer
        p.z -= p.speed;
        
        // Reset if it passes the camera
        if (p.z <= 0) {
          p.z = 2000;
          p.x = (Math.random() - 0.5) * 2000;
          p.y = (Math.random() - 0.5) * 2000;
        }

        // Project 3D to 2D
        const scale = fov / (fov + p.z);
        const x2d = p.x * scale + centerX;
        const y2d = p.y * scale + centerY;

        // Opacity fades in as it comes closer
        const opacity = Math.min(1, (2000 - p.z) / 1000);

        ctx.beginPath();
        ctx.arc(x2d, y2d, p.size * scale * 2, 0, Math.PI * 2);
        
        // Convert hex to rgba for opacity
        const hex = p.color;
        const r = parseInt(hex.slice(1, 3), 16);
        const g = parseInt(hex.slice(3, 5), 16);
        const b = parseInt(hex.slice(5, 7), 16);
        
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${opacity * 0.4})`; // Keep it subtle (0.4 max opacity)
        ctx.fill();
      }

      animationFrameId = requestAnimationFrame(draw);
    };

    draw();

    return () => {
      window.removeEventListener('resize', resize);
      cancelAnimationFrame(animationFrameId);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 pointer-events-none z-[-1] opacity-50"
      style={{ background: 'transparent' }}
    />
  );
}
