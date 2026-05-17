import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { motion } from 'motion/react';

interface ProjectImage3DProps {
  imageUrl: string;
  depthMapUrl: string;
  width: string;
  height: string;
  threshold?: number;
}

const ProjectImage3D: React.FC<ProjectImage3DProps> = ({
  imageUrl,
  depthMapUrl,
  width,
  height,
  threshold = 0.05,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const materialRef = useRef<THREE.ShaderMaterial | null>(null);
  const isHoveredRef = useRef(false);
  const isInViewRef = useRef(false);
  
  const mouse = useRef(new THREE.Vector2(0, 0));
  const targetMouse = useRef(new THREE.Vector2(0, 0));
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    if (!containerRef.current) return;

    const container = containerRef.current;
    let renderer: THREE.WebGLRenderer | null = null;
    let scene: THREE.Scene | null = null;
    let camera: THREE.OrthographicCamera | null = null;
    let material: THREE.ShaderMaterial | null = null;
    let geometry: THREE.PlaneGeometry | null = null;
    let texture: THREE.Texture | null = null;
    let depthMap: THREE.Texture | null = null;
    let animationId: number;
    let isInitialized = false;

    const cleanup = () => {
      cancelAnimationFrame(animationId);
      resizeObserver.disconnect();
      if (renderer) {
        if (container.contains(renderer.domElement)) {
          container.removeChild(renderer.domElement);
        }
        renderer.dispose();
      }
      if (geometry) geometry.dispose();
      if (material) material.dispose();
      if (texture) texture.dispose();
      if (depthMap) depthMap.dispose();
    };

    const handleResize = () => {
      if (!renderer || !material || !container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      renderer.setSize(rect.width, rect.height);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      material.uniforms.uResolution.value.set(rect.width, rect.height);
    };

    const resizeObserver = new ResizeObserver(() => {
      handleResize();
    });
    resizeObserver.observe(container);

    const init = () => {
      if (isInitialized) return;
      isInitialized = true;

      scene = new THREE.Scene();
      camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      
      renderer = new THREE.WebGLRenderer({ 
        antialias: true, 
        alpha: true, 
        powerPreference: 'high-performance'
      });
      
      const gl = renderer.getContext();
      renderer.domElement.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        console.warn('WebGL context lost');
        setIsReady(false);
      }, false);
      
      renderer.domElement.addEventListener('webglcontextrestored', () => {
        console.info('WebGL context restored');
        isInitialized = false;
        init();
      }, false);
      rendererRef.current = renderer;
      
      const rect = container.getBoundingClientRect();
      const initialWidth = rect.width || 680;
      const initialHeight = rect.height || 382.5;
      
      renderer.setSize(initialWidth, initialHeight);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); 
      container.appendChild(renderer.domElement);

      const loader = new THREE.TextureLoader();
      loader.setCrossOrigin('anonymous');
      
      let mainTextureLoaded = false;
      let depthTextureLoaded = !depthMapUrl;
      let renderedCount = 0;

      texture = loader.load(imageUrl, (t) => {
        mainTextureLoaded = true;
        t.minFilter = THREE.LinearFilter;
        t.generateMipmaps = false;
      });
      
      depthMap = depthMapUrl ? loader.load(depthMapUrl, (t) => {
        depthTextureLoaded = true;
        t.minFilter = THREE.LinearFilter;
        t.generateMipmaps = false;
      }) : null;

      const PARALLAX_INTENSITY = 0.5; 

      material = new THREE.ShaderMaterial({
        uniforms: {
          uTexture: { value: texture },
          uDepthMap: { value: depthMap || new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, THREE.RGBAFormat) },
          uMouse: { value: new THREE.Vector2(0, 0) },
          uHasDepth: { value: !!depthMapUrl },
          uThreshold: { value: threshold * PARALLAX_INTENSITY },
          uResolution: { value: new THREE.Vector2(initialWidth, initialHeight) },
          uImageResolution: { value: new THREE.Vector2(680, 382.5) },
        },
        vertexShader: `
          precision highp float;
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          precision highp float;
          uniform sampler2D uTexture;
          uniform sampler2D uDepthMap;
          uniform vec2 uMouse;
          uniform bool uHasDepth;
          uniform float uThreshold;
          uniform vec2 uResolution;
          uniform vec2 uImageResolution;
          varying vec2 vUv;

          void main() {
            float zoom = 1.05;
            vec2 res = uResolution;
            if (res.x < 1.0) res.x = uImageResolution.x;
            if (res.y < 1.0) res.y = uImageResolution.y;
            
            vec2 ratio = vec2(
              min((res.x / res.y) / (uImageResolution.x / uImageResolution.y), 1.0),
              min((res.y / res.x) / (uImageResolution.y / uImageResolution.x), 1.0)
            );
            vec2 uv = vec2(
              (vUv.x - 0.5) * ratio.x / zoom + 0.5,
              (vUv.y - 0.5) * ratio.y / zoom + 0.5
            );

            // Bounds check to avoid wrapping artifacts
            if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
              discard;
            }

            float depth = uHasDepth ? texture2D(uDepthMap, uv).r : 0.5;
            vec2 offset = uMouse * (depth - 0.5) * uThreshold;
            
            const int SAMPLES = 8;
            vec4 color = vec4(0.0);
            float totalWeight = 0.0;
            for(int i = 0; i < SAMPLES; i++) {
              float t = float(i) / float(SAMPLES - 1);
              float weight = 1.0 - abs(t - 0.5) * 2.0; 
              weight = pow(weight, 0.5); 
              vec2 sampleUv = uv + offset * t;
              color += texture2D(uTexture, sampleUv) * weight;
              totalWeight += weight;
            }
            
            if (totalWeight > 0.0) color /= totalWeight;
            else color = texture2D(uTexture, uv);

            float dist = distance(vUv, vec2(0.5));
            float vignette = smoothstep(0.8, 0.4, dist);
            color.rgb *= mix(0.85, 1.0, vignette);
            gl_FragColor = vec4(color.rgb, 1.0);
          }
        `,
      });

      geometry = new THREE.PlaneGeometry(2, 2);
      const mesh = new THREE.Mesh(geometry, material);
      scene.add(mesh);

      const animate = () => {
        animationId = requestAnimationFrame(animate);

        if (renderer && scene && camera && material) {
          if (isHoveredRef.current) {
            // Updated via mouseMove
          } else {
            const time = performance.now() * 0.001;
            const drift = new THREE.Vector2(Math.sin(time) * 0.001, Math.cos(time) * 0.001);
            targetMouse.current.lerp(drift, 0.02);
          }
          
          mouse.current.lerp(targetMouse.current, 0.1);
          material.uniforms.uMouse.value.copy(mouse.current);
          
          renderer.render(scene, camera);
        }
        
        if (!isReady && mainTextureLoaded && depthTextureLoaded) {
          renderedCount++;
          if (renderedCount >= 20 && (texture?.image as any)?.complete !== false) {
            setIsReady(true);
          }
        }
      };

      animate();
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        isInViewRef.current = entry.isIntersecting;
        if (entry.isIntersecting) {
          if (!isInitialized) {
            init();
          }
        } else {
          // If out of view, cleanup to free up WebGL context slots for other cards
          if (isInitialized) {
            cleanup();
            isInitialized = false;
            renderer = null;
            scene = null;
            camera = null;
            material = null;
            geometry = null;
            texture = null;
            depthMap = null;
            setIsReady(false); // Reset ready state so it fades in again when returning
          }
        }
      },
      { rootMargin: '400px' } // tighter margin to be more context-efficient
    );
    observer.observe(container);

    return () => {
      observer.disconnect();
      cleanup();
    };
  }, [imageUrl, depthMapUrl, threshold]);

  return (
    <div 
      className="relative overflow-hidden"
      onMouseEnter={() => { isHoveredRef.current = true; }}
      onMouseLeave={() => { isHoveredRef.current = false; }}
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        targetMouse.current.set(x, y);
      }}
      style={{ width, height }}
    >
      {/* Fallback Image - Cross fades with WebGL */}
      <img 
        src={imageUrl} 
        alt="" 
        className="absolute inset-0 w-full h-full object-cover transition-opacity duration-500 pointer-events-none"
        style={{ opacity: isReady ? 0 : 1, zIndex: 1 }}
        referrerPolicy="no-referrer"
      />
      
      {/* WebGL Mount Point */}
      <motion.div 
        ref={containerRef} 
        className="absolute inset-0 w-full h-full"
        initial={{ opacity: 0 }}
        animate={{ opacity: isReady ? 1 : 0 }}
        transition={{ duration: 0.6, ease: "easeOut" }}
        style={{ zIndex: 2, transform: 'translateZ(0)' }}
      />
    </div>
  );
};

export default ProjectImage3D;
