package gg.osrskit;

import com.google.gson.Gson;
import java.io.IOException;
import java.nio.file.StandardCopyOption;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import javax.inject.Inject;
import net.runelite.client.plugins.Plugin;
import net.runelite.client.plugins.PluginDescriptor;
import net.runelite.client.plugins.PluginManager;
import net.runelite.client.task.Schedule;
import net.runelite.client.util.Filepath;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

@PluginDescriptor(
    name = "OSRSKit",
    internalName = "osrskit",
    description = "Save plugin names and on/off states locally for OSRSKit"
)
public class OSRSKitPlugin extends Plugin
{
    private static final Logger log = LoggerFactory.getLogger(OSRSKitPlugin.class);

    @Inject
    private PluginManager manager;

    @Inject
    private Gson gson;

    private String lastExport;

    // Capture the settled profile, including disabled plugins which never start.
    @Schedule(period = 5, unit = ChronoUnit.SECONDS, asynchronous = true)
    public synchronized void refresh()
    {
        List<Status> plugins = new ArrayList<>();
        for (Plugin plugin : manager.getPlugins())
        {
            PluginDescriptor descriptor = plugin.getClass().getAnnotation(PluginDescriptor.class);
            if (descriptor != null && !descriptor.hidden() && !descriptor.developerPlugin())
            {
                plugins.add(new Status(descriptor.name(), manager.isPluginEnabled(plugin)));
            }
        }
        plugins.sort(Comparator.comparing(status -> status.name, String.CASE_INSENSITIVE_ORDER));
        String json = gson.toJson(plugins);
        if (plugins.isEmpty() || json.equals(lastExport))
        {
            return;
        }

        try
        {
            Filepath directory = getPluginDirectory();
            directory.createDirectories();
            Filepath temp = directory.createTempFile("plugins-", ".tmp");
            try
            {
                temp.write(json);
                temp.moveTo(directory.join("plugins.json"),
                    StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
                lastExport = json;
            }
            finally
            {
                temp.deleteIfExists();
            }
        }
        catch (IOException e)
        {
            log.warn("Could not save OSRSKit plugin list", e);
        }
    }

    private static final class Status
    {
        final String name;
        final boolean enabled;

        Status(String name, boolean enabled)
        {
            this.name = name;
            this.enabled = enabled;
        }
    }
}
