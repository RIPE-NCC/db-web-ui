package net.ripe.whois.config;

import jakarta.servlet.Filter;
import net.ripe.whois.CustomCacheFilter;
import net.ripe.whois.RemoteAddressFilter;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class FilterConfiguration {

    private final CustomCacheFilter cacheFilter;
    private final RemoteAddressFilter remoteAddressFilter;

    @Autowired
    public FilterConfiguration(final CustomCacheFilter cacheFilter, final RemoteAddressFilter remoteAddressFilter) {
        this.cacheFilter = cacheFilter;
        this.remoteAddressFilter = remoteAddressFilter;
    }

    @Bean
    public FilterRegistrationBean cacheFilter() {
        return getFilterRegistrationBeanFor(cacheFilter);
    }

    @Bean
    public FilterRegistrationBean remoteIpFilter() {
        return getFilterRegistrationBeanFor(remoteAddressFilter);
    }

    private FilterRegistrationBean getFilterRegistrationBeanFor(final Filter filter) {
        final FilterRegistrationBean filterRegistrationBean = new FilterRegistrationBean(filter);
        filterRegistrationBean.addUrlPatterns("/*");
        return filterRegistrationBean;
    }


}
