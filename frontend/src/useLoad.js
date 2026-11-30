import { useCallback, useEffect, useState } from 'react';

// Runs an API call when a page opens, and again whenever one of deps changes.
// Returns the result, the error if it failed, and a reload function.
export function useLoad(load, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true });

  const run = useCallback(() => {
    let current = true;
    setState((previous) => ({ ...previous, loading: true, error: null }));
    load()
      .then((data) => current && setState({ data, error: null, loading: false }))
      .catch((error) => current && setState({ data: null, error, loading: false }));
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(run, [run]);

  const setData = (data) => setState((previous) => ({ ...previous, data }));
  return { ...state, reload: run, setData };
}
