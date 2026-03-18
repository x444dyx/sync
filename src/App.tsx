/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { fetchTopScores, submitScore, type LeaderboardEntry } from './lib/leaderboard';

// --- Constants ---
const COLORS = {
  bg: '#050505',
  primary: '#FFFFFF',
  secondary: '#404040',
  accent: '#FFFFFF',
  danger: '#FF3B30',
  success: '#34C759',
};

type ShapeType = 'CIRCLE' | 'SQUARE' | 'TRIANGLE' | 'STAR';

const INITIAL_SPEED = 0.04;
const SPEED_INCREMENT = 0.003;
const MAX_SPEED = 0.15;
const INITIAL_TARGET_SIZE = 0.6; // Radians
const MIN_TARGET_SIZE = 0.25;

// --- Helper Functions for Shapes ---
const getPointOnShape = (angle: number, shape: ShapeType, radius: number) => {
  const normalizedAngle = ((angle % (Math.PI * 2)) + (Math.PI * 2)) % (Math.PI * 2);

  switch (shape) {
    case 'SQUARE': {
      const r = radius / Math.max(Math.abs(Math.cos(normalizedAngle)), Math.abs(Math.sin(normalizedAngle)));
      return { x: Math.cos(normalizedAngle) * r, y: Math.sin(normalizedAngle) * r };
    }
    case 'TRIANGLE': {
      const section = (Math.PI * 2) / 3;
      const offset = -Math.PI / 2;
      const theta = (normalizedAngle - offset + Math.PI * 2) % section - section / 2;
      const r = (radius * Math.cos(Math.PI / 3)) / Math.cos(theta);
      return { x: Math.cos(normalizedAngle) * r, y: Math.sin(normalizedAngle) * r };
    }
    case 'STAR': {
      const section = (Math.PI * 2) / 10;
      const rInner = radius * 0.45;
      const rOuter = radius;
      const i = Math.floor((normalizedAngle + Math.PI / 2 + section / 2) / section);
      const r = i % 2 === 0 ? rOuter : rInner;

      const t = ((normalizedAngle + Math.PI / 2 + section / 2) % section) / section;
      const nextR = (i + 1) % 2 === 0 ? rOuter : rInner;
      const interpR = r * (1 - t) + nextR * t;

      return { x: Math.cos(normalizedAngle) * interpR, y: Math.sin(normalizedAngle) * interpR };
    }
    case 'CIRCLE':
    default:
      return { x: Math.cos(normalizedAngle) * radius, y: Math.sin(normalizedAngle) * radius };
  }
};

const drawShapePath = (
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  shape: ShapeType,
  startAngle: number,
  endAngle: number,
  isSegment: boolean
) => {
  ctx.beginPath();
  const steps = isSegment ? 100 : 200;
  const range = isSegment ? (endAngle - startAngle) : Math.PI * 2;

  for (let i = 0; i <= steps; i++) {
    const angle = isSegment ? startAngle + (range * (i / steps)) : (Math.PI * 2 * (i / steps));
    const p = getPointOnShape(angle, shape, radius);
    if (i === 0) ctx.moveTo(cx + p.x, cy + p.y);
    else ctx.lineTo(cx + p.x, cy + p.y);
  }

  if (!isSegment) ctx.closePath();
  ctx.stroke();
};

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [gameState, setGameState] = useState<'START' | 'PLAYING' | 'GAMEOVER'>('START');
  const [shape, setShape] = useState<ShapeType>('CIRCLE');
  const [score, setScore] = useState(0);
  const [highScore, setHighScore] = useState(() => {
    const saved = localStorage.getItem('sync_high_score');
    return saved ? parseInt(saved, 10) : 0;
  });

  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [playerName, setPlayerName] = useState('');
  const [isSubmittingScore, setIsSubmittingScore] = useState(false);
  const [scoreSubmitted, setScoreSubmitted] = useState(false);
  const [leaderboardError, setLeaderboardError] = useState('');

  // Game Logic Refs
  const gameRef = useRef({
    angle: 0,
    targetStart: 0,
    targetSize: INITIAL_TARGET_SIZE,
    speed: INITIAL_SPEED,
    direction: 1,
    lastTime: 0,
    isActive: false,
    perfectHit: false,
    failFlash: 0,
    successFlash: 0,
  });

  const loadLeaderboard = useCallback(async () => {
    try {
      const data = await fetchTopScores();
      setLeaderboard(data);
      setLeaderboardError('');
    } catch (err) {
      console.error(err);
      setLeaderboardError('Could not load leaderboard');
    }
  }, []);

  // --- Game Loop Logic ---
  const spawnTarget = useCallback(() => {
    const g = gameRef.current;
    let newStart;
    do {
      newStart = Math.random() * Math.PI * 2;
    } while (Math.abs(newStart - g.angle) < 1);

    g.targetStart = newStart;
    g.targetSize = Math.max(MIN_TARGET_SIZE, INITIAL_TARGET_SIZE - (score * 0.005));
  }, [score]);

  const handleInput = useCallback(() => {
    if (gameState !== 'PLAYING') return;

    const g = gameRef.current;
    const normalizedAngle = ((g.angle % (Math.PI * 2)) + (Math.PI * 2)) % (Math.PI * 2);
    const targetEnd = (g.targetStart + g.targetSize) % (Math.PI * 2);

    let isHit = false;
    if (g.targetStart < targetEnd) {
      isHit = normalizedAngle >= g.targetStart && normalizedAngle <= targetEnd;
    } else {
      isHit = normalizedAngle >= g.targetStart || normalizedAngle <= targetEnd;
    }

    if (isHit) {
      setScore(s => {
        const newScore = s + 1;
        if (newScore > highScore) {
          setHighScore(newScore);
          localStorage.setItem('sync_high_score', newScore.toString());
        }
        return newScore;
      });

      g.speed = Math.min(MAX_SPEED, g.speed + SPEED_INCREMENT);
      g.successFlash = 1;
      spawnTarget();
    } else {
      g.failFlash = 1;
      setGameState('GAMEOVER');
    }
  }, [gameState, highScore, spawnTarget]);

  const startGame = () => {
    const g = gameRef.current;
    g.angle = 0;
    g.speed = INITIAL_SPEED;
    g.targetSize = INITIAL_TARGET_SIZE;
    g.failFlash = 0;
    g.successFlash = 0;
    setScore(0);
    setPlayerName('');
    setScoreSubmitted(false);
    setLeaderboardError('');
    spawnTarget();
    setGameState('PLAYING');
  };

  const handleSubmitScore = async () => {
    if (isSubmittingScore || scoreSubmitted) return;

    try {
      setIsSubmittingScore(true);
      setLeaderboardError('');
      await submitScore(playerName, score);
      setScoreSubmitted(true);
      await loadLeaderboard();
    } catch (err) {
      console.error(err);
      setLeaderboardError(err instanceof Error ? err.message : 'Failed to submit score');
    } finally {
      setIsSubmittingScore(false);
    }
  };

  useEffect(() => {
    loadLeaderboard();
  }, [loadLeaderboard]);

  useEffect(() => {
    if (gameState === 'GAMEOVER') {
      loadLeaderboard();
      setScoreSubmitted(false);
      setPlayerName('');
    }
  }, [gameState, loadLeaderboard]);

  // --- Rendering ---
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    let animationFrameId: number;

    const render = (time: number) => {
      const g = gameRef.current;
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();

      if (canvas.width !== rect.width * dpr || canvas.height !== rect.height * dpr) {
        canvas.width = rect.width * dpr;
        canvas.height = rect.height * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      const cx = rect.width / 2;
      const cy = rect.height / 2;
      const radius = Math.min(cx, cy) * 0.7;

      ctx.fillStyle = COLORS.bg;
      ctx.fillRect(0, 0, rect.width, rect.height);

      if (gameState === 'PLAYING') {
        g.angle += g.speed;
      }

      ctx.strokeStyle = COLORS.secondary;
      ctx.lineWidth = 2;
      drawShapePath(ctx, cx, cy, radius, shape, 0, 0, false);

      ctx.strokeStyle = COLORS.primary;
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';

      ctx.shadowBlur = 15;
      ctx.shadowColor = 'rgba(255, 255, 255, 0.5)';
      drawShapePath(ctx, cx, cy, radius, shape, g.targetStart, g.targetStart + g.targetSize, true);
      ctx.shadowBlur = 0;

      const p = getPointOnShape(g.angle, shape, radius);
      const nx = cx + p.x;
      const ny = cy + p.y;

      ctx.beginPath();
      ctx.arc(nx, ny, 8, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.primary;
      ctx.fill();

      if (g.successFlash > 0) {
        ctx.strokeStyle = `rgba(255, 255, 255, ${g.successFlash * 0.5})`;
        ctx.lineWidth = 2;
        drawShapePath(ctx, cx, cy, radius + (1 - g.successFlash) * 40, shape, 0, 0, false);
        g.successFlash -= 0.05;
      }

      if (g.failFlash > 0) {
        ctx.fillStyle = `rgba(255, 59, 48, ${g.failFlash * 0.2})`;
        ctx.fillRect(0, 0, rect.width, rect.height);
        g.failFlash -= 0.02;
      }

      ctx.restore();
      animationFrameId = requestAnimationFrame(render);
    };

    animationFrameId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animationFrameId);
  }, [gameState, shape]);

  // Handle Global Click/Touch
  useEffect(() => {
    const handleGlobalInput = (e: MouseEvent | TouchEvent) => {
      if ((e.target as HTMLElement).closest('button')) return;
      if ((e.target as HTMLElement).closest('input')) return;

      if (gameState === 'PLAYING') {
        handleInput();
      }
    };

    window.addEventListener('mousedown', handleGlobalInput);
    window.addEventListener('touchstart', handleGlobalInput);
    return () => {
      window.removeEventListener('mousedown', handleGlobalInput);
      window.removeEventListener('touchstart', handleGlobalInput);
    };
  }, [gameState, handleInput]);

  return (
    <div
      className="fixed inset-0 flex flex-col items-center justify-center overflow-hidden select-none touch-none"
      style={{ backgroundColor: COLORS.bg, fontFamily: 'system-ui, -apple-system, sans-serif' }}
    >
      {/* Canvas Layer */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full"
        style={{ cursor: gameState === 'PLAYING' ? 'pointer' : 'default' }}
      />

      {/* UI Overlay */}
      <div className="relative z-10 flex flex-col items-center pointer-events-none w-full px-4">
        {/* Score Display */}
        <AnimatePresence mode="wait">
          {gameState === 'PLAYING' && (
            <motion.div
              key="score"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="text-7xl sm:text-8xl font-light tracking-tighter text-white opacity-20"
            >
              {score}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Start Screen */}
        {gameState === 'START' && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="flex flex-col items-center pointer-events-auto w-full"
          >
            <div className="flex flex-col items-center justify-center mb-12">
              <h1 className="text-5xl sm:text-6xl font-extralight tracking-[0.2em] text-white mb-2">SYNC</h1>
              <p className="text-[10px] text-neutral-500 tracking-[0.4em] uppercase">Precision is everything</p>
            </div>

            {/* Shape Selector */}
            <div className="flex gap-4 sm:gap-6 mb-12">
              {(['CIRCLE', 'SQUARE', 'TRIANGLE', 'STAR'] as ShapeType[]).map((s) => (
                <button
                  key={s}
                  onClick={() => setShape(s)}
                  className={`w-10 h-10 flex items-center justify-center rounded-lg transition-all duration-300 ${
                    shape === s ? 'bg-white text-black scale-110' : 'text-white/40 hover:text-white'
                  }`}
                >
                  {s === 'CIRCLE' && <div className="w-4 h-4 rounded-full border-2 border-current" />}
                  {s === 'SQUARE' && <div className="w-4 h-4 border-2 border-current" />}
                  {s === 'TRIANGLE' && (
                    <div className="w-0 h-0 border-l-[8px] border-l-transparent border-r-[8px] border-r-transparent border-b-[14px] border-b-current" />
                  )}
                  {s === 'STAR' && (
                    <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current">
                      <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                    </svg>
                  )}
                </button>
              ))}
            </div>

            <button
              onClick={startGame}
              className="px-10 py-4 border border-white/20 rounded-full text-white text-sm tracking-widest uppercase hover:bg-white hover:text-black transition-all duration-500 backdrop-blur-sm"
            >
              Begin
            </button>

            <div className="w-full max-w-sm mt-12">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[10px] uppercase tracking-[0.25em] text-white/40">
                  Global Top 100
                </span>
                <span className="text-[10px] uppercase tracking-[0.25em] text-white/25">
                  Name / Score
                </span>
              </div>

              <div className="max-h-48 overflow-y-auto rounded-3xl border border-white/10 bg-white/5">
                {leaderboard.length === 0 ? (
                  <div className="p-6 text-center text-white/40 text-sm">
                    No scores yet
                  </div>
                ) : (
                  <div className="divide-y divide-white/5">
                    {leaderboard.slice(0, 10).map((entry, index) => (
                      <div
                        key={entry.id}
                        className="grid grid-cols-[56px_1fr_auto] items-center gap-3 px-4 py-3"
                      >
                        <span className="text-sm text-white/40 tabular-nums">
                          #{index + 1}
                        </span>
                        <span className="text-sm font-medium truncate text-white">
                          {entry.name}
                        </span>
                        <span className="text-sm tabular-nums text-white/80">
                          {entry.score}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}

        {/* Game Over Screen */}
        {gameState === 'GAMEOVER' && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex flex-col items-center pointer-events-auto w-full max-w-md"
          >
            <div className="text-neutral-500 text-[10px] tracking-[0.3em] uppercase mb-2">Final Score</div>
            <div className="text-7xl sm:text-8xl font-extralight text-white mb-8">{score}</div>

            {score >= highScore && score > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="text-emerald-400 text-[10px] tracking-[0.4em] uppercase mb-8"
              >
                New Best
              </motion.div>
            )}

            <div className="w-full max-w-sm mb-6">
              <div className="text-[10px] uppercase tracking-[0.25em] text-white/40 mb-3 text-center">
                Submit your score
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  maxLength={12}
                  placeholder="Your name"
                  className="flex-1 bg-white/10 border border-white/10 rounded-2xl px-4 py-3 outline-none text-white placeholder:text-white/30"
                  disabled={isSubmittingScore || scoreSubmitted}
                />
                <button
                  onClick={handleSubmitScore}
                  disabled={isSubmittingScore || scoreSubmitted || playerName.trim().length < 2}
                  className="px-5 py-3 bg-white text-black rounded-2xl font-semibold disabled:opacity-50 w-full sm:w-auto"
                >
                  {scoreSubmitted ? 'Done' : isSubmittingScore ? 'Saving...' : 'Submit'}
                </button>
              </div>

              {leaderboardError && (
                <p className="text-red-300 text-xs mt-3 text-center">{leaderboardError}</p>
              )}
            </div>

            {/* Shape Selector */}
            <div className="flex gap-4 sm:gap-6 mb-8">
              {(['CIRCLE', 'SQUARE', 'TRIANGLE', 'STAR'] as ShapeType[]).map((s) => (
                <button
                  key={s}
                  onClick={() => setShape(s)}
                  className={`w-10 h-10 flex items-center justify-center rounded-lg transition-all duration-300 ${
                    shape === s ? 'bg-white text-black scale-110' : 'text-white/40 hover:text-white'
                  }`}
                >
                  {s === 'CIRCLE' && <div className="w-4 h-4 rounded-full border-2 border-current" />}
                  {s === 'SQUARE' && <div className="w-4 h-4 border-2 border-current" />}
                  {s === 'TRIANGLE' && (
                    <div className="w-0 h-0 border-l-[8px] border-l-transparent border-r-[8px] border-r-transparent border-b-[14px] border-b-current" />
                  )}
                  {s === 'STAR' && (
                    <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current">
                      <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                    </svg>
                  )}
                </button>
              ))}
            </div>

            <div className="w-full max-w-sm mb-8">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[10px] uppercase tracking-[0.25em] text-white/40">
                  Global Top 100
                </span>
                <span className="text-[10px] uppercase tracking-[0.25em] text-white/25">
                  Name / Score
                </span>
              </div>

              <div className="max-h-56 sm:max-h-72 overflow-y-auto rounded-3xl border border-white/10 bg-white/5">
                {leaderboard.length === 0 ? (
                  <div className="p-6 text-center text-white/40 text-sm">
                    No scores yet
                  </div>
                ) : (
                  <div className="divide-y divide-white/5">
                    {leaderboard.map((entry, index) => (
                      <div
                        key={entry.id}
                        className="grid grid-cols-[56px_1fr_auto] items-center gap-3 px-4 py-3"
                      >
                        <span className="text-sm text-white/40 tabular-nums">
                          #{index + 1}
                        </span>
                        <span className="text-sm font-medium truncate text-white">
                          {entry.name}
                        </span>
                        <span className="text-sm tabular-nums text-white/80">
                          {entry.score}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <button
              onClick={startGame}
              className="px-10 py-4 bg-white text-black rounded-full text-sm tracking-widest uppercase hover:opacity-80 transition-all duration-300"
            >
              Try Again
            </button>
          </motion.div>
        )}
      </div>

      {/* Persistent High Score */}
      <div className="absolute top-12 left-0 right-0 flex justify-center opacity-30">
        <div className="text-[10px] tracking-[0.3em] uppercase text-white">
          Best {highScore}
        </div>
      </div>

      {/* Footer Branding */}
      <footer className="absolute bottom-8 left-0 right-0 flex justify-center opacity-40 z-20">
        <a
          href="https://www.ayteelabs.com"
          target="_blank"
          rel="noopener noreferrer"
          className="text-[10px] tracking-[0.2em] uppercase text-white font-light hover:opacity-100 transition-opacity duration-300"
        >
          Created by AyTee Labs
        </a>
      </footer>

      {/* Ambient Glows */}
      <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-white/5 rounded-full blur-[120px] pointer-events-none" />
      <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-white/5 rounded-full blur-[120px] pointer-events-none" />
    </div>
  );
}