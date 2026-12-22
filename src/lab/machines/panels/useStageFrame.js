import { useEffect } from 'react';

// Hands the state on screen to the 3D stage.
export function useStageFrame(onFrame, machine, frame) {
  useEffect(() => {
    onFrame({ ...frame, machine });
  }, [onFrame, machine, frame]);
}
