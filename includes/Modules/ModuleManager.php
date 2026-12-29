<?php
/**
 * Module Manager - Handles registration and initialization of all modules
 */

namespace WeRocket\Tools\Modules;

use WeRocket\Tools\Modules\ClickCollect\ClickCollectModule;
use WeRocket\Tools\Modules\CompanyInfo\CompanyInfoModule;
use WeRocket\Tools\Modules\LoginPage\LoginPageModule;
use WeRocket\Tools\Modules\Security\SecurityModule;
use WeRocket\Tools\Modules\Content\ContentModule;
use WeRocket\Tools\Modules\Administration\AdministrationModule;
use WeRocket\Tools\Modules\Seo\SeoModule;
use WeRocket\Tools\Modules\Cookies\CookiesModule;
use WeRocket\Tools\Modules\GoogleReviews\GoogleReviewsModule;
use WeRocket\Tools\Modules\Retractation\RetractationModule;

class ModuleManager {

    /**
     * Drapeau posé quand un module est activé ou désactivé : ses adresses
     * (ex. « Mon compte → Rétractation ») ne sont enregistrées qu'au chargement
     * suivant, donc les règles d'URL sont régénérées à ce moment-là. Sans ça,
     * la page répondait 404 jusqu'à un passage manuel par Réglages → Permaliens.
     */
    private const FLUSH_FLAG = 'werocket_tools_flush_rewrite';

    /** @var ModuleInterface[] */
    private array $modules = [];

    /** @var ModuleInterface[] */
    private array $active_modules = [];

    public function register_modules(): void {
        $this->register(new CookiesModule());
        $this->register(new GoogleReviewsModule());
        $this->register(new RetractationModule());
        $this->register(new ClickCollectModule());
        $this->register(new CompanyInfoModule());
        $this->register(new LoginPageModule());
        $this->register(new SecurityModule());
        $this->register(new ContentModule());
        $this->register(new AdministrationModule());
        $this->register(new SeoModule());

        // Allow third-party modules registration
        do_action('werocket_tools_register_modules', $this);
    }

    public function register(ModuleInterface $module): void {
        $this->modules[$module->get_id()] = $module;
    }

    public function init_active_modules(): void {
        $options = get_option('werocket_tools_options', []);
        $active_modules = $options['active_modules'] ?? [];

        foreach ($this->modules as $id => $module) {
            if (!empty($active_modules[$id])) {
                $module->init();
                $this->active_modules[$id] = $module;
            }
        }

        // Après les modules (priorité 10), qui y déclarent leurs adresses.
        add_action('init', [$this, 'maybe_flush_rewrite_rules'], 99);
    }

    public function maybe_flush_rewrite_rules(): void {
        if (get_option(self::FLUSH_FLAG)) {
            delete_option(self::FLUSH_FLAG);
            flush_rewrite_rules(false);
        }
    }

    /**
     * @return ModuleInterface[]
     */
    public function get_all_modules(): array {
        return $this->modules;
    }

    /**
     * @return ModuleInterface[]
     */
    public function get_active_modules(): array {
        return $this->active_modules;
    }

    public function get_module(string $id): ?ModuleInterface {
        return $this->modules[$id] ?? null;
    }

    public function is_module_active(string $id): bool {
        return isset($this->active_modules[$id]);
    }

    public function activate_module(string $id): bool {
        $options = get_option('werocket_tools_options', []);
        $options['active_modules'][$id] = true;
        update_option(self::FLUSH_FLAG, 1, false);
        return update_option('werocket_tools_options', $options);
    }

    public function deactivate_module(string $id): bool {
        $options = get_option('werocket_tools_options', []);
        $options['active_modules'][$id] = false;
        update_option(self::FLUSH_FLAG, 1, false);
        return update_option('werocket_tools_options', $options);
    }
}
