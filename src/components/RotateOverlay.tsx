import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';

const RotateOverlay: React.FC = () => {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const checkOrientation = () => {
      // Check if it's a mobile/tablet device (using simple width check or UA)
      const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) 
        || (window.innerWidth <= 1024 && window.innerHeight > window.innerWidth);
      
      // If it's a mobile device in portrait mode, show overlay
      if (isMobile && window.innerHeight > window.innerWidth) {
        setIsVisible(true);
      } else {
        setIsVisible(false);
      }
    };

    checkOrientation();
    window.addEventListener('resize', checkOrientation);
    window.addEventListener('orientationchange', checkOrientation);

    return () => {
      window.removeEventListener('resize', checkOrientation);
      window.removeEventListener('orientationchange', checkOrientation);
    };
  }, []);

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-[#dcdcdd]/80 backdrop-blur-md px-10 text-center"
        >
          <motion.div
            animate={{ rotate: [0, 90, 90, 0] }}
            transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
            className="mb-8"
          >
            <svg 
              width="64" 
              height="64" 
              viewBox="0 0 24 24" 
              fill="none" 
              stroke="black" 
              strokeWidth="1.5" 
              strokeLinecap="round" 
              strokeLinejoin="round"
            >
              <rect x="5" y="2" width="14" height="20" rx="2" ry="2" />
              <line x1="12" y1="18" x2="12.01" y2="18" />
            </svg>
          </motion.div>
          <h2 className="font-noto font-bold text-2xl mb-4 text-black">请横屏浏览</h2>
          <p className="font-noto text-black/60 max-w-xs">
            为了获得最佳体验，请将您的设备旋转至横屏模式。
            <br />
            Please rotate your device to landscape mode for the best experience.
          </p>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default RotateOverlay;
