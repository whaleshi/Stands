import {QueryClient} from '@tanstack/react-query';
export const API_INTERVAL = 2000;
export const queryClient = new QueryClient({defaultOptions:{queries:{staleTime:API_INTERVAL,refetchInterval:API_INTERVAL,retry:1,gcTime:300000},mutations:{retry:false}}});
