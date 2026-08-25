<?php session_start();
 include "includes/auth.php";
 include "includes/config.php"; 
 $ip = $_SERVER["REMOTE_ADDR"];

 $ip_log = $con->query("select * from alogs where ip = '$ip'");
  if($ip_log->rowCount() == 0)
  {
  echo "<script>document.location.href='login.php?err=location'</script>";
  exit();
  } else {
  $sql_settings = $con->query("select * from `settings` where `entry_id` = 1");
  $res_settings = $sql_settings->fetch(PDO::FETCH_OBJ);
  }
  

 ?>
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <title><?php echo $res_settings->title; ?> - Admin Panel</title>
    
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
    <meta name="apple-mobile-web-app-capable" content="yes">    
    <link rel="icon" href="../<?php echo $res_settings->fav_icon; ?>" type="image/x-icon">
    <link href="./css/bootstrap.min.css" rel="stylesheet">
    <link href="./css/bootstrap-responsive.min.css" rel="stylesheet">
    
    <link href="http://fonts.googleapis.com/css?family=Open+Sans:400italic,600italic,400,600" rel="stylesheet">
    <link href="./css/font-awesome.min.css" rel="stylesheet">        
    
    <link href="./css/ui-lightness/jquery-ui-1.10.0.custom.min.css" rel="stylesheet">
    
    <link href="./css/base-admin-3.css" rel="stylesheet">
    <link href="./css/base-admin-3-responsive.css" rel="stylesheet">
    
    <link href="./css/pages/dashboard.css" rel="stylesheet">   

    <link href="./css/custom.css" rel="stylesheet">
<script src="get.js"></script>
    <!-- Le HTML5 shim, for IE6-8 support of HTML5 elements -->
    <!--[if lt IE 9]>
      <script src="http://html5shim.googlecode.com/svn/trunk/html5.js"></script>
    <![endif]-->
    
    
    <link rel="stylesheet" type="text/css" media="all" href="calender/jsDatePick_ltr.min.css" />

<script type="text/javascript" src="calender/jsDatePick.min.1.3.js"></script>

<script type="text/javascript">
	window.onload = function(){
		new JsDatePick({
			useMode:2,
			target:"date1",
			dateFormat:"%d-%m-%Y"
			
		});
		new JsDatePick({
			useMode:2,
			target:"date2",
			dateFormat:"%d-%m-%Y"
			
		});
	};
</script>


  </head>

<body>

<nav class="navbar navbar-inverse" role="navigation">

	<div class="container">
  <!-- Brand and toggle get grouped for better mobile display -->
  <div class="navbar-header">
    <button type="button" class="navbar-toggle" data-toggle="collapse" data-target=".navbar-ex1-collapse">
      <span class="sr-only">Toggle navigation</span>
      <i class="icon-cog"></i>
    </button>
    <a class="navbar-brand" href="./index.php"><?php echo $res_settings->title; ?> - Admin Panel </a></a>
  </div>

  <!-- Collect the nav links, forms, and other content for toggling -->
  <div class="collapse navbar-collapse navbar-ex1-collapse">
    <ul class="nav navbar-nav navbar-right">
      <li class="dropdown">
						
			<a href="javscript:;" class="dropdown-toggle" data-toggle="dropdown">
				<i class="icon-cog"></i>
				Settings
				<b class="caret"></b>
			</a>
			
			<ul class="dropdown-menu">
				
			<li><a href="backup.php">Database Backup</a></li>
              <li><a href="change-password.php">Change Password</a></li>
              <li><a href="logout.php">Logout</a></li>
			</ul>
			
		</li>

		
    </ul>
    
   
  </div><!-- /.navbar-collapse -->
</div> <!-- /.container -->
</nav>
    



    
<div class="subnavbar">

	<div class="subnavbar-inner">
	
		<div class="container">
			
			<a href="javascript:;" class="subnav-toggle" data-toggle="collapse" data-target=".subnav-collapse">
		      <span class="sr-only">Toggle navigation</span>
		      <i class="icon-reorder"></i>
		      
		    </a>

			<div class="collapse subnav-collapse">
				<ul class="mainnav">
				
					<li class="active">
						<a href="./index.php">
							<i class="icon-home"></i>
							<span>Home</span>
						</a>	    				
					</li>

					<li class="active">
						<a href="./bulk-upload.php">
							<i class="icon-file"></i>
							<span>Bulk Upload</span>
						</a>	    				
					</li>
                   <li class="active">
						<a href="./tracking.php">
							<i class="icon-bar-chart"></i>
							<span>Tracking</span>
						</a>	    				
					</li>
                     <!-- <li class="active">
						<a href="./vendors.php">
							<i class="icon-truck"></i>
							<span>Vendors</span>
						</a>	    				
					</li> -->
					<li class="active dropdown">					
						<a href="javascript:;" class="dropdown-toggle" data-toggle="dropdown">
							<i class="icon-bar-chart"></i>
							<span>Master Data</span>
							<b class="caret"></b>
						</a>	    
					
						<ul class="dropdown-menu">
					
						<li><a href="./status.php">Manage Status</a></li>
						<li><a href="./countries.php">Manage Countries</a></li>
					
						</ul> 				
					</li>
					
					<li class="active">
						<a href="./logs.php">
							<i class="icon-key"></i>
							<span>Logs</span>
						</a>	    				
					</li>
					
					
					
				
				</ul>
			</div> <!-- /.subnav-collapse -->

		</div> <!-- /container -->
	
	</div> <!-- /subnavbar-inner -->

</div> <!-- /subnavbar -->
  