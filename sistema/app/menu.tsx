import { Redirect } from 'expo-router';

// O antigo Menu agora é a aba "Mais".
export default function Menu() {
  return <Redirect href="/mais" />;
}
