package com.chitchat.notification.push;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** {@code chitchat.push.*} */
@ConfigurationProperties(prefix = "chitchat.push")
public class PushProperties {
    /** Where recipients' names and device tokens come from. */
    private String userServiceUrl = "http://localhost:8081";
    /** Expo's push endpoint; overridable for tests or a self-hosted relay. */
    private String expoUrl = "https://exp.host/--/api/v2/push/send";
    /** Optional. Required only when "enhanced push security" is on in the Expo project. */
    private String expoAccessToken = "";
    /**
     * Whether pushes carry the message text. Off sends "New message" instead,
     * so content never passes through Expo, Google or Apple.
     */
    private boolean includeContent = true;
    /** Master switch, for environments that must not reach the internet. */
    private boolean enabled = true;

    public String getUserServiceUrl() {
        return userServiceUrl;
    }

    public void setUserServiceUrl(String userServiceUrl) {
        this.userServiceUrl = userServiceUrl;
    }

    public String getExpoUrl() {
        return expoUrl;
    }

    public void setExpoUrl(String expoUrl) {
        this.expoUrl = expoUrl;
    }

    public String getExpoAccessToken() {
        return expoAccessToken;
    }

    public void setExpoAccessToken(String expoAccessToken) {
        this.expoAccessToken = expoAccessToken;
    }

    public boolean isIncludeContent() {
        return includeContent;
    }

    public void setIncludeContent(boolean includeContent) {
        this.includeContent = includeContent;
    }

    public boolean isEnabled() {
        return enabled;
    }

    public void setEnabled(boolean enabled) {
        this.enabled = enabled;
    }
}
