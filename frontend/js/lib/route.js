// Which screen a signed-out visitor gets for a route name.
export const publicScreen = (name) => (name ? 'login' : 'landing');
