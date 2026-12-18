<?php
/**
 * Limite les tentatives de connexion par adresse IP : après N échecs, blocage de
 * quelques minutes ; après M blocages, blocage de 24 heures.
 */

namespace WeRocket\Tools\Modules\Security;

use WP_Error;

class LoginLimiter {

    private const LONG_LOCK = DAY_IN_SECONDS;

    public function __construct(
        private int $max_attempts,
        private int $lock_minutes,
        private int $max_lockouts,
    ) {}

    public function register(): void {
        add_filter('authenticate', [$this, 'block_if_locked'], 99, 1);
        add_action('wp_login_failed', [$this, 'record_failure']);
        add_action('wp_login', [$this, 'reset'], 10, 0);
    }

    private static function key(): string {
        return md5((string) ($_SERVER['REMOTE_ADDR'] ?? ''));
    }

    public static function locked_until(): int {
        return (int) get_transient('werocket_login_lock_' . self::key());
    }

    public function block_if_locked($user) {
        $until = self::locked_until();
        if ($until > time()) {
            $minutes = (int) ceil(($until - time()) / 60);
            return new WP_Error('werocket_login_locked', sprintf(
                /* translators: %s: délai */
                __('<strong>Trop de tentatives de connexion.</strong> Réessayez dans %s.', 'werocket-tools'),
                $minutes >= 120 ? sprintf(__('%d heures', 'werocket-tools'), (int) ceil($minutes / 60)) : sprintf(_n('%d minute', '%d minutes', $minutes, 'werocket-tools'), $minutes)
            ));
        }
        return $user;
    }

    public function record_failure(): void {
        if (self::locked_until() > time()) {
            return;
        }
        $key = 'werocket_login_fails_' . self::key();
        $state = get_transient($key);
        $state = is_array($state) ? $state : ['n' => 0, 'lockouts' => 0];
        $state['n']++;
        if ($state['n'] >= $this->max_attempts) {
            $state['n'] = 0;
            $state['lockouts']++;
            $long = $state['lockouts'] >= $this->max_lockouts;
            $duration = $long ? self::LONG_LOCK : $this->lock_minutes * MINUTE_IN_SECONDS;
            set_transient('werocket_login_lock_' . self::key(), time() + $duration, $duration);
            if ($long) {
                $state['lockouts'] = 0;
            }
        }
        set_transient($key, $state, DAY_IN_SECONDS);
    }

    public function reset(): void {
        delete_transient('werocket_login_fails_' . self::key());
    }
}
