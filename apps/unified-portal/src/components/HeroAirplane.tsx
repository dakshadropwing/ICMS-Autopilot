'use client';

import { Suspense, useRef, useEffect } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useGLTF, Environment, Preload, Trail } from '@react-three/drei';
import { useScroll, useSpring } from 'framer-motion';
import * as THREE from 'three';

function Model({ springScroll }: { springScroll: any }) {
  const { scene } = useGLTF('/models/airplane.glb');
  const outerGroup = useRef<THREE.Group>(null);
  const rollGroup = useRef<THREE.Group>(null);
  const { viewport } = useThree();
  
  const currentCenter = useRef(new THREE.Vector3(0, 0.5, 0));

  useFrame((state, delta) => {
    if (!outerGroup.current || !rollGroup.current) return;
    
    // 1. Get butter-smooth scroll progress (0 to 1) from Framer Motion spring
    const progress = (state.clock.getElapsedTime() * 0.05) % 1.0; // Continuous looping flight
    
    // Map progress to virtual time `t`. A full page scroll covers ~15 units of time.
    const t = progress * 15.0;
    
    const isMobile = viewport.width < 12;
    
    // 2. Mouse parallax
    const baseCenterX = isMobile ? 0 : -2.0;
    const baseCenterY = 0.5;
    
    const targetX = baseCenterX + (state.pointer.x * 1.5);
    const targetY = baseCenterY + (state.pointer.y * 1.5);
    currentCenter.current.x = THREE.MathUtils.lerp(currentCenter.current.x, targetX, delta * 2);
    currentCenter.current.y = THREE.MathUtils.lerp(currentCenter.current.y, targetY, delta * 2);

    const radiusX = isMobile ? viewport.width * 0.45 : 6.0;
    const radiusZ = 4.0;
    
    // 3. Define the zigzag flight path
    const getPathPos = (time: number) => {
      return new THREE.Vector3(
        Math.sin(time * 1.5) * radiusX,
        Math.sin(time * 2.2) * 2.5,
        Math.cos(time * 1.0) * radiusZ
      );
    };

    const pathPos = getPathPos(t);
    const pathNextPos = getPathPos(t + 0.1); 
    
    // 4. Define the static "Hero" rest pose
    // Positioned near the text on the left side
    const restCenterX = isMobile ? 0 : -0.5;
    const restPos = new THREE.Vector3(restCenterX, 0.0, 2.0); // Brought closer (Z=2)
    const restTarget = new THREE.Vector3(restCenterX + 2.0, 0.0, 10.0); // Look straight out (+Z)
    
    // 5. Blend based purely on the spring progress (0 at top, 1 after ~10% of scroll)
    const blend = 1.0;
    const smoothBlend = 1.0;
    
    const currentPos = restPos.clone().lerp(pathPos, smoothBlend);
    const currentNextPos = restTarget.clone().lerp(pathNextPos, smoothBlend);
    
    // Add a continuous tiny idle bob
    const idleTime = state.clock.getElapsedTime();
    currentPos.y += Math.sin(idleTime * 2) * 0.15;
    currentNextPos.y += Math.sin(idleTime * 2) * 0.15;
    
    outerGroup.current.position.copy(currentPos);
    outerGroup.current.lookAt(currentNextPos);
    
    // 6. Calculate Bank (Roll)
    let targetRoll = 0;
    if (smoothBlend > 0.01) {
      const dx = Math.cos(t * 1.5) * 1.5 * radiusX;
      const dz = -Math.sin(t * 1.0) * 1.0 * radiusZ;
      const ddx = -Math.sin(t * 1.5) * 2.25 * radiusX;
      const ddz = -Math.cos(t * 1.0) * 1.0 * radiusZ;
      
      const turnRate = (dz * ddx - dx * ddz) / (dx * dx + dz * dz + 0.001);
      const maxBank = Math.PI / 2.2; 
      
      targetRoll = THREE.MathUtils.clamp(-Math.atan(turnRate * 4.0), -maxBank, maxBank) * smoothBlend;
    }
    
    rollGroup.current.rotation.z = THREE.MathUtils.lerp(rollGroup.current.rotation.z, targetRoll, delta * 5);
  });

  return (
    <group ref={outerGroup}>
      <group ref={rollGroup}>
        {/* Refined Jet Contrail Effect */}
        <Trail width={0.6} length={200} color="#ffffff" decay={1.5} attenuation={(t) => t * t}>
          <group rotation={[0, 0, 0]}>
            <primitive object={scene} scale={0.09} />
          </group>
        </Trail>
        
      </group>
    </group>
  );
}

export default function HeroAirplane() {
  const { scrollYProgress } = useScroll();
  const springScroll = useSpring(scrollYProgress, {
    stiffness: 80,
    damping: 25,
    restDelta: 0.0001
  });

  return (
    
    <div className="absolute inset-0 pointer-events-none" style={{ opacity: 0.95 }}>
      <Canvas camera={{ position: [0, 0, 12], fov: 45 }}>
        <ambientLight intensity={1.8} />
        <directionalLight position={[10, 15, 10]} intensity={3.5} castShadow />
        <directionalLight position={[-10, -10, -5]} intensity={1.5} color="#10b981" />
        
        <Environment preset="city" />
        <Suspense fallback={null}>
          <Model springScroll={springScroll} />
          <Preload all />
        </Suspense>
      </Canvas>
    </div>
  );
}
