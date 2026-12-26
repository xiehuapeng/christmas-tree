export function hands({video,onStatus,onCamera,onAction,canFlip}) {
  const quality = (navigator.hardwareConcurrency || 4)<=4 ? .6 : 1;
  let dead=false,held=false,raf=0;
  let generation = 0,
    camState = 'off',
    stream = null,
    tracker = null,
    camTimer = 0;
  let lastDetect = -1,
    lastFrame = -1,
    videoReadyAt = 0,
    errors = 0,
    seenAt = -Infinity,
    handPresent = false,
    ignoreUntil = 0;
  let gesture = '',
    votes = 0,
    since = 0,
    pinchHeld = false,
    relaxing = 0,
    lastPinch = -Infinity;
  const stopTracks = (s) => s?.getTracks().forEach((t) => t.stop());
  function resetVote() {
    gesture = '';
    votes = 0;
    since = 0;
  }
  function loseHand(now) {
    resetVote();
    relaxing = 0;
    // 短暂遮挡不算松开。连续投票则必须从第一帧重新算。
    if (now - seenAt >= 600) {
      held=false;
      pinchHeld = false;
      if (handPresent) {
        handPresent = false;
        onStatus('把手举到镜头前');
      }
    }
  }
  function recognize(lm, now) {
    if (!lm || now < ignoreUntil) {
      loseHand(now);
      return;
    }
    const aspect = (video?.videoWidth || 640) / (video?.videoHeight || 480);
    const d = (a, b) => Math.hypot((lm[a].x - lm[b].x) * aspect, lm[a].y - lm[b].y);
    // 以腕部到中指根和掌宽中较长的一项为尺度。方向和远近变化不会直接改变阈值。
    const palm = Math.max(d(0, 9), d(5, 17));
    if (!Number.isFinite(palm) || palm < 0.045) {
      loseHand(now);
      return;
    }
    if (!handPresent) {
      handPresent = true;
      onStatus(canFlip()?'张掌放烟花，捏合换照片':'张掌放烟花，再握拳松开试试');
    }
    seenAt = now;
    const gap = d(4, 8) / palm;
    const reach = (d(0, 8) + d(0, 12) + d(0, 16) + d(0, 20)) / (4 * palm);
    const extended = [8, 12, 16, 20].filter((i) => d(0, i) > d(0, i - 2) * 1.12).length;
    const fist = reach < 1.2 && extended <= 1;
    let action = '';
    if (fist) action = 'TREE';
    else if (gap < 0.27) action = 'FOCUS';
    else if (reach > 1.52 && extended >= 3 && gap > 0.46) action = 'SCATTER';
    if (gap > 0.34 || fist) {
      if (!relaxing) relaxing = now;
      if (now - relaxing >= (gap > 0.43 ? 65 : 175)) pinchHeld = false;
    } else relaxing = 0;
    if (action !== gesture) {
      gesture = action;
      votes = 1;
      since = now;
    } else votes++;
    if (
      action === 'FOCUS' &&
      !pinchHeld &&
      votes >= 3 &&
      now - since >= 90 &&
      now - lastPinch >= 600 &&
      canFlip()
    ) {
      onAction('photo');
      pinchHeld = true;
      lastPinch = now;
    } else if (action==='SCATTER' && votes>=3 && now-since>140 && !held){
      held=true;
      onAction('fire',1-lm[9].x,lm[9].y);
    } else if (action!=='SCATTER' && votes>=2){
      held=false;
    }
  }
  function closeCamera(state = 'off', message = '') {
    ++generation;
    cancelAnimationFrame(raf);
    clearTimeout(camTimer);
    if (video) {
      video.pause();
      video.srcObject = null;
    }
    stopTracks(stream);
    stream = null;
    if (tracker) {
      try {
        tracker.close();
      } catch {}
      tracker = null;
    }
    lastDetect = lastFrame = -1;
    errors = 0;
    handPresent = false;
    seenAt = lastPinch = -Infinity;
    loseHand(performance.now());
    camState = state;
    if (!dead) {
      onCamera(state);
      if (message) onStatus(message);
    }
  }
  async function toggleCamera(enable) {
    if (dead) return false;
    if (!enable) {
      closeCamera('off', '手势已关闭');
      return false;
    }
    if (camState === 'on' || camState === 'loading') return camState === 'on';
    if (!video || !navigator.mediaDevices?.getUserMedia || document.hidden) {
      closeCamera('error', '当前无法使用摄像头，可用按钮操作');
      return false;
    }
    const run = ++generation;
    camState = 'loading';
    onCamera(camState);
    onStatus('请允许使用前置摄像头');
    const failTimeout = () => {
      if (run === generation) closeCamera('error', '手势启动超时，可重试或使用按钮');
    };
    camTimer = setTimeout(failTimeout, 30000);
    try {
      const incoming = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      if (run !== generation) {
        stopTracks(incoming);
        return false;
      }
      stream = incoming;
      stream.getVideoTracks().forEach((t) =>
        t.addEventListener(
          'ended',
          () => {
            if (run === generation) closeCamera('error', '摄像头已中断，可重新开启');
          },
          { once: true }
        )
      );
      video.muted = true;
      video.playsInline = true;
      video.srcObject = stream;
      await video.play();
      if (run !== generation) return false;
      clearTimeout(camTimer);
      camTimer = setTimeout(failTimeout, 45000);
      onStatus('正在加载手势识别…');
      const { FilesetResolver, HandLandmarker } = await import('../vendor/tasks-vision/vision_bundle.mjs');
      if (run !== generation) return false;
      const vision = await FilesetResolver.forVisionTasks(
        new URL('../vendor/tasks-vision/wasm', import.meta.url).href
      );
      if (run !== generation) return false;
      const model = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: new URL('../vendor/hand_landmarker.task', import.meta.url).href,
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        numHands: 1,
      });
      if (run !== generation) {
        model.close();
        return false;
      }
      clearTimeout(camTimer);
      tracker = model;
      videoReadyAt = performance.now();
      camState = 'on';
      onCamera('on');
      raf=requestAnimationFrame(tick);
      onStatus('把手举到镜头前');
      return true;
    } catch (e) {
      if (run === generation)
        closeCamera(
          'error',
          stream
            ? '手势加载失败，可重试或使用按钮'
            : e?.name === 'NotAllowedError'
              ? '未获摄像头权限，可用按钮操作'
              : '无法打开摄像头，可用按钮操作'
        );
      return false;
    }
  }

  function detect(now) {
    if (!tracker) return;
    if (video.readyState < 2) {
      if (now - videoReadyAt > 8000) closeCamera('error', '未收到摄像头画面，可重新开启');
      return;
    }
    videoReadyAt = now;
    if (now - lastDetect < (quality < 0.8 ? 86 : 50)) return;
    if (video.currentTime === lastFrame && now - lastDetect < 300) return;
    lastFrame = video.currentTime;
    lastDetect = now;
    try {
      // MediaPipe Web 的视频时间戳使用毫秒。
      const result = tracker.detectForVideo(video, now);
      recognize(result.landmarks?.[0], now);
      errors = 0;
    } catch {
      loseHand(now);
      if (++errors >= 5) closeCamera('error', '手势识别中断，可重新开启');
    }
  }

  function tick(now){
    if(!dead && camState==='on'){
      detect(now);
      if (camState==='on') raf=requestAnimationFrame(tick);
    }
  }
  const pause=()=>{
    if(camState==='on'||camState==='loading') closeCamera('off','已暂停摄像头');
  };
  const check=()=>{if(document.hidden)pause()};
  document.addEventListener('visibilitychange',check);
  window.addEventListener('pagehide',pause);
  return {toggleCamera,pause,destroy(){
    dead=true;
    closeCamera();
    document.removeEventListener('visibilitychange',check);
    window.removeEventListener('pagehide',pause);
  }};
}
