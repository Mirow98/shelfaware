from django.urls import include, path

from shelfaware.api import views

urlpatterns = [
    path("me/", views.MeView.as_view(), name="shelfaware_api_me"),
    path("library/", views.LibraryView.as_view(), name="shelfaware_api_library"),
    path(
        "library/facets/",
        views.FacetsView.as_view(),
        name="shelfaware_api_facets",
    ),
    path(
        "items/<int:item_id>/",
        views.TitleView.as_view(),
        name="shelfaware_api_title",
    ),
    path(
        "items/<int:item_id>/group/",
        views.AnimeGroupView.as_view(),
        name="shelfaware_api_anime_group",
    ),
    path(
        "items/<int:item_id>/group/undo/",
        views.AnimeGroupUndoView.as_view(),
        name="shelfaware_api_anime_group_undo",
    ),
    path(
        "items/<int:item_id>/progress/",
        views.ProgressView.as_view(),
        name="shelfaware_api_progress",
    ),
    path(
        "items/<int:item_id>/progress/undo/",
        views.UndoView.as_view(),
        name="shelfaware_api_undo",
    ),
    path(
        "items/<int:item_id>/lists/",
        views.TitleListsView.as_view(),
        name="shelfaware_api_title_lists",
    ),
    path(
        "items/<int:item_id>/lists/<int:list_id>/",
        views.TitleListView.as_view(),
        name="shelfaware_api_title_list",
    ),
    path(
        "entries/<str:media_type>/<int:entry_id>/",
        views.EntryView.as_view(),
        name="shelfaware_api_entry",
    ),
    path(
        "titles/<str:media_type>/<str:source>/<str:media_id>/",
        views.TitleDataView.as_view(),
        name="shelfaware_api_title_data",
    ),
    path(
        "titles/<str:media_type>/<str:source>/<str:media_id>/info/",
        views.TitleInfoView.as_view(),
        name="shelfaware_api_title_info",
    ),
    path(
        "titles/<str:media_type>/<str:source>/<str:media_id>/seasons/<int:number>/",
        views.SeasonView.as_view(),
        name="shelfaware_api_season",
    ),
    path(
        "titles/<str:media_type>/<str:source>/<str:media_id>/episodes/<str:code>/",
        views.EpisodePageView.as_view(),
        name="shelfaware_api_episode_page",
    ),
    path(
        "titles/<str:media_type>/<str:source>/<str:media_id>/episodes/<str:code>/credits/",
        views.EpisodeCreditsView.as_view(),
        name="shelfaware_api_episode_credits",
    ),
    path(
        "items/<int:item_id>/seasons/<int:season>/episodes/<int:episode>/",
        views.EpisodeView.as_view(),
        name="shelfaware_api_episode",
    ),
    path(
        "items/<int:item_id>/seasons/<int:season>/watch-released/",
        views.WatchReleasedView.as_view(),
        name="shelfaware_api_watch_released",
    ),
    path(
        "items/<int:item_id>/viewings/",
        views.ViewingsView.as_view(),
        name="shelfaware_api_viewings",
    ),
    path(
        "titles/anime/mal/<str:media_id>/episodes/",
        views.AnimeEpisodesView.as_view(),
        name="shelfaware_api_anime_episodes",
    ),
    path(
        "items/<int:item_id>/episodes/watch-released/",
        views.AnimeReleasedView.as_view(),
        name="shelfaware_api_anime_released",
    ),
    path(
        "items/<int:item_id>/episodes/<int:number>/",
        views.AnimeEpisodeView.as_view(),
        name="shelfaware_api_anime_episode",
    ),
    path(
        "items/<int:item_id>/specials/<int:special>/",
        views.AnimeSpecialView.as_view(),
        name="shelfaware_api_anime_special",
    ),
    path(
        "anime-viewings/<int:viewing_id>/",
        views.AnimeViewingView.as_view(),
        name="shelfaware_api_anime_viewing",
    ),
    path(
        "episodes/<int:episode_id>/",
        views.EpisodeDateView.as_view(),
        name="shelfaware_api_episode_date",
    ),
    path(
        "home/layout/",
        views.HomeLayoutView.as_view(),
        name="shelfaware_api_home_layout",
    ),
    path(
        "home/month/",
        views.MonthView.as_view(),
        name="shelfaware_api_home_month",
    ),
    path(
        "home/continue/",
        views.ContinueView.as_view(),
        name="shelfaware_api_home_continue",
    ),
    path(
        "home/releases/",
        views.ReleasesView.as_view(),
        name="shelfaware_api_home_releases",
    ),
    path("calendar/", views.CalendarView.as_view(), name="shelfaware_api_calendar"),
    path(
        "calendar/refresh/",
        views.CalendarRefreshView.as_view(),
        name="shelfaware_api_calendar_refresh",
    ),
    path("dashboard/", views.DashboardView.as_view(), name="shelfaware_api_dashboard"),
    path(
        "dashboard/scores/",
        views.DashboardScoresView.as_view(),
        name="shelfaware_api_dashboard_scores",
    ),
    path(
        "dashboard/library/",
        views.DashboardLibraryView.as_view(),
        name="shelfaware_api_dashboard_library",
    ),
    path("discover/", views.DiscoverView.as_view(), name="shelfaware_api_discover"),
    path(
        "discover/pick/",
        views.PickView.as_view(),
        name="shelfaware_api_discover_pick",
    ),
    path(
        "discover/ranking/",
        views.RankingView.as_view(),
        name="shelfaware_api_ranking",
    ),
    path(
        "discover/dismissed/",
        views.DismissedView.as_view(),
        name="shelfaware_api_dismissed",
    ),
    path(
        "queue/tidy/",
        views.TidyQueueView.as_view(),
        name="shelfaware_api_tidy_queue",
    ),
    path(
        "queue/tidy/undo/",
        views.TidyUndoView.as_view(),
        name="shelfaware_api_tidy_undo",
    ),
    path("search/", views.SearchView.as_view(), name="shelfaware_api_search"),
    path("tags/", views.TagListView.as_view(), name="shelfaware_api_tags"),
    path("csrf/", views.CsrfView.as_view(), name="shelfaware_api_csrf"),
    path("sync/", include("shelfaware.api.sync")),
    path("sync/", include("shelfaware.api.link")),
    path("sync/", include("shelfaware.api.steam")),
    path("sync/", include("shelfaware.api.imports")),
    path("", include("shelfaware.api.letterboxd")),
    path("music/", include("shelfaware.api.music")),
    path("lists/", include("shelfaware.api.lists")),
]
