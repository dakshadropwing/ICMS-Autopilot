'use client';

import { Suspense, useRef, useEffect } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useGLTF, Environment, Preload } from '@react-three/drei';
import * as THREE from 'three';

function Model() {
  const { scene } = useGLTF('/models/airplane.glb');
  const group = useRef<THREE.Group>(null);
  const { viewport } = useThree();
  
  // Store current center for smooth mouse parallax interpolation
  const currentCenter = useRef(new THREE.Vector3(0, 0.5, 0));

  useEffect(() => {
    if (group.current) {
      // YXZ allows independent Yaw, Pitch, Roll calculation
      group.current.rotation.order = 'YXZ';
    }
  }, []);

  useFrame((state, delta) => {
    if (!group.current) return;
    
    const t = state.clock.getElapsedTime();
    
    // 1. Mouse Parallax (Interactive center point)
    const isMobile = viewport.width < 12;
    const baseCenterX = isMobile ? 0 : -2.5;
    const baseCenterY = 0.5;
    
    const targetX = baseCenterX + (state.pointer.x * 1.5);
    const targetY = baseCenterY + (state.pointer.y * 1.5);
    
    // Smoothly interpolate the center position
    currentCenter.current.x = THREE.MathUtils.lerp(currentCenter.current.x, targetX, delta * 2);
    currentCenter.current.y = THREE.MathUtils.lerp(currentCenter.current.y, targetY, delta * 2);

    // 2. Flight Path Math (Lissajous Figure-8 Curve)
    const speed = 0.35;
    const radiusX = isMobile ? viewport.width * 0.4 : 5.0;
    const radiusZ = 3.5;
    
    // Position
    const x = Math.sin(t * speed) * radiusX;
    const z = Math.sin(t * speed * 2) * radiusZ;
    const y = Math.cos(t * speed * 1.5) * 0.8;
    
    // Velocity (First derivatives for heading and pitch)
    const dx = Math.cos(t * speed) * radiusX * speed;
    const dz = Math.cos(t * speed * 2) * 2 * radiusZ * speed;
    const dy = -Math.sin(t * speed * 1.5) * 1.5 * 0.8 * speed;
    
    // Acceleration (Second derivatives for turn rate / bank angle)
    const ddx = -Math.sin(t * speed) * radiusX * speed * speed;
    const ddz = -Math.sin(t * speed * 2) * 4 * radiusZ * speed * speed;
    
    // 3. True Flight Dynamics
    const horizontalSpeed = Math.sqrt(dx * dx + dz * dz);
    
    // Yaw (Heading)
    const yaw = Math.atan2(dx, dz);
    
    // Pitch (Angle up/down based on vertical velocity)
    const pitch = Math.atan2(dy, horizontalSpeed);
    
    // Roll (Bank angle based on turn rate)
    // d(yaw)/dt = (dz*ddx - dx*ddz) / (dx^2 + dz^2)
    const turnRate = (dz * ddx - dx * ddz) / (dx * dx + dz * dz);
    const maxBank = Math.PI / 2.5; 
    const roll = THREE.MathUtils.clamp(-Math.atan(turnRate * 6.0), -maxBank, maxBank);
    
    // Apply position & rotation
    group.current.position.set(currentCenter.current.x + x, currentCenter.current.y + y, z);
    group.current.rotation.set(pitch, yaw, roll);
  });

  return (
    <group ref={group} dispose={null}>
      {/* Correction Group to make the nose face +Z */}
      <group rotation={[0, -Math.PI / 2, 0]}>
        <primitive object={scene} scale={0.045} />
      </group>
    </group>
  );
}

export default function HeroAirplane() {
  return (
    <div className="absolute inset-0 z-0 pointer-events-none" style={{ opacity: 0.9 }}>
      <Canvas camera={{ position: [0, 0, 12], fov: 45 }}>
        <ambientLight intensity={1.8} />
        <directionalLight position={[10, 15, 10]} intensity={2.5} castShadow />
        {/* Subtle brand-colored rim light */}
        <directionalLight position={[-10, -10, -5]} intensity={1.5} color="#10b981" />
        
        <Environment preset="city" />
        <Suspense fallback={null}>
          <Model />
          <Preload all />
        </Suspense>
      </Canvas>
    </div>
  );
}
