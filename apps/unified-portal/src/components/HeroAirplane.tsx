'use client';

import { Suspense, useRef, useEffect } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useGLTF, Environment, Preload } from '@react-three/drei';
import * as THREE from 'three';

function Model() {
  const { scene } = useGLTF('/models/airplane.glb');
  const group = useRef<THREE.Group>(null);
  const { viewport } = useThree();

  useEffect(() => {
    if (group.current) {
      // Set rotation order to Yaw-Pitch-Roll to make banking and pitching work independently of heading
      group.current.rotation.order = 'YXZ';
    }
  }, []);

  useFrame((state) => {
    if (group.current) {
      const t = state.clock.getElapsedTime();
      
      const speed = 0.5;
      const isMobile = viewport.width < 12;
      const centerX = isMobile ? 0 : -2.5; 
      
      const radiusX = isMobile ? viewport.width * 0.35 : 4.5;
      const radiusZ = 3.0;
      const centerY = 0.5;
      
      // Clockwise orbit
      group.current.position.x = centerX + Math.cos(t * speed) * radiusX;
      group.current.position.z = Math.sin(t * speed) * radiusZ;
      group.current.position.y = centerY + Math.sin(t * speed * 2) * 0.4;
      
      const dx = -Math.sin(t * speed) * radiusX;
      const dz = Math.cos(t * speed) * radiusZ;
      
      // Y: Heading
      group.current.rotation.y = Math.atan2(dx, dz);
      
      // Z: Roll (bank into the right turn -> negative Z)
      group.current.rotation.z = -Math.PI / 8; 
      
      // X: Pitch (pitch up slightly -> negative X)
      group.current.rotation.x = -Math.PI / 20;
    }
  });

  return (
    <group ref={group} dispose={null}>
      {/* 
        Correction Group:
        If the model is flying sideways, it's because its native forward direction 
        is +X or -X instead of +Z. We rotate by -90 deg on Y to fix the orientation. 
      */}
      <group rotation={[0, -Math.PI / 2, 0]}>
        <primitive object={scene} scale={0.045} />
      </group>
    </group>
  );
}

export default function HeroAirplane() {
  return (
    <div className="absolute inset-0 z-0 pointer-events-none" style={{ opacity: 0.9 }}>
      <Canvas camera={{ position: [0, 0, 10], fov: 45 }}>
        <ambientLight intensity={1.5} />
        <directionalLight position={[10, 10, 5]} intensity={2.5} castShadow />
        <Environment preset="city" />
        <Suspense fallback={null}>
          <Model />
          <Preload all />
        </Suspense>
      </Canvas>
    </div>
  );
}
