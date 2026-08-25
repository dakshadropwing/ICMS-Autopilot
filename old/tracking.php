<?php 
error_reporting(E_ALL);
ini_set('display_errors', 1);
//require_once "tracking-admin/includes/config.php";
?>

<html>
<head>
<title>Uniex Courier</title>
<script src="https://ajax.googleapis.com/ajax/libs/angularjs/1.6.4/angular.min.js"></script>
<meta charset="utf-8">
<link rel="stylesheet" href="css/reset.css" type="text/css" media="all">
<link rel="stylesheet" href="css/layout.css" type="text/css" media="all">
<link rel="stylesheet" href="css/style.css" type="text/css" media="all">
 <link  rel="stylesheet" href="css/www_rate_calc_frame.css">
<script type="text/javascript" src="js/jquery-1.4.2.js" ></script>
<script type="text/javascript" src="js/cufon-yui.js"></script>
<script type="text/javascript" src="js/cufon-replace.js"></script> 
<script type="text/javascript" src="js/Myriad_Pro_italic_600.font.js"></script>
<script type="text/javascript" src="js/Myriad_Pro_italic_400.font.js"></script>
<script type="text/javascript" src="js/Myriad_Pro_400.font.js"></script>
<script type="text/javascript">
//<![CDATA[
try{if (!window.CloudFlare) {var CloudFlare=[{verbose:0,p:0,byc:0,owlid:"cf",bag2:1,mirage2:0,oracle:0,paths:{cloudflare:"/cdn-cgi/nexp/dok3v=02fcfa4f56/"},atok:"2143ef7a8abdbb10440a3f3aadd97fcb",petok:"517e44f1c9bf05095385b6bb2f3b45769db25233-1391061611-1800",zone:"localtimes.info",rocket:"0",apps:{}}];CloudFlare.push({"apps":{"ape":"6581791d92ea5dfb0bb6352a94d38f9e"}});var a=document.createElement("script"),b=document.getElementsByTagName("script")[0];a.async=!0;a.src="//ajax.cloudflare.com/cdn-cgi/nexp/dok3v=221574e73d/cloudflare.min.js";b.parentNode.insertBefore(a,b);}}catch(e){};
//]]>
</script>
<!--[if lt IE 9]>
	<script type="text/javascript" src="http://info.template-help.com/files/ie6_warning/ie6_script_other.js"></script>
	<script type="text/javascript" src="js/html5.js"></script>
<![endif]-->

<style>
#cycler{position:relative;}
#cycler img{position:absolute;z-index:1}
#cycler img.active{z-index:3}
</style>

<script>
$(document).ready(function(){
	setInterval('cycleImages()', 5000);
     $("#track").hide();
      $(function(){
		 params = getParams();
		 trackingno = unescape(params["trackingno"]);
		 if(trackingno!=""){
			 $('#txtTrackNumber').val(trackingno); 
			 $('#gobut1').trigger("click");
	     }
	 });

     
     
     
     
     
	$('#gobut').click(function(){
	     $("#track").show();
	   var trackno=new Array();
	   var trackingno=$('#bnrTrackNumber').val();
       if(trackingno!=""){
	      trackno=trackingno.split(',');
		  $("#trackdetails").empty();
		   for(i=0; i < trackno.length; i++){
		       track=trackno[i];
			   $("#trackdetails").append("");
				  $.ajax({
					url:"tracking_Action.php",
					data:{trackingno:track},
					success:function(data){
					  $("#trackdetails").append(data);
					 
					}
				 }); 
		  }
		}
	});
	
	$('#gobut1').click(function(){
	     $("#track").show();
	     var trackno=new Array();
	     var trackingno=$('#txtTrackNumber').val();
         if(trackingno!=""){
	        trackno=trackingno.split(',');
		    $("#trackdetails").empty();
		    for(i=0; i < trackno.length; i++){
		       track=trackno[i];
			   $("#trackdetails").append("");
     
					 $.ajax({
						url:"tracking_Action.php",
						data:{trackingno:track},
						success:function(data){
      					  $("#trackdetails").append(data);
						
						}
					 });
		 }
		 }
	});
});
function cycleImages(){
      var $active = $('#cycler .active');
      var $next = ($active.next().length > 0) ? $active.next() : $('#cycler img:first');
      $next.css('z-index',2);//move the next image up the pile
      $active.fadeOut(1500,function(){//fade out the top image
	  $active.css('z-index',1).show().removeClass('active');//reset the z-index and unhide the image
          $next.css('z-index',3).addClass('active');//make the next image the top one
      });
    }
    
    function getParams(){
if(document.URL.length!=0){
var idx = document.URL.indexOf('?');
var params = new Array();
if (idx != -1) {
var pairs = document.URL.substring(idx+1, document.URL.length).split('&');
for (var i=0; i<pairs.length; i++){
nameVal = pairs[i].split('=');
params[nameVal[0]] = nameVal[1];
}
}
return params;
}
}
</script>
<script src="js/clock.js">

</script>
<head>
<body>
<body id="page1">
<div class="body1">
	<div class="main">
<!-- header -->
		<header>
			<div class="wrapper">
				<h1>
						<img src="images/logo.PNG" height="70px" width="190px"><br/>
                  
                   <span style=" margin-top:5px; margin-left:5px; font-size:15px; ">ONE STOP LOGISTICS PROVIDER</span>
				</h1> 
          <div class="box3"><!--<img src="images/logoall.jpg">  --><h1 ><span style="font-size:28px;width:100%;">Send Courier to Worldwide</span></h1>
      <br /><br/><div id="cycler" ><img class="active" src="images/dhls.png" style="margin-left:-330px;margin-top:10px;">

      
      </div>
   </div>
   </div>  <div class="box4"><center><p>CALL FOR PICKUP  (+91)  93808 39266</p></center></div>

		 <div><nav style="float:none; ">
						<ul id="menu" style="margin-top:-33px;">
							<li><a href="index.html">Home</a></li>
							<li><a href="about.html">About us</a></li>
							<li id="menu_active"><a href="tracking.php">Tracking</a></li>
							<li><a href="service.html">Our Service</a></li>
							<li><a href="network.html">Network</a></li>
                            <li><a href="contact.html">Contacts</a></li>
                             <li><a href="download.html">Download</a></li>
                            <li><a href="login.html">Member login</a></li>
                           
						</ul>
                         
					</nav></div>
       
				</div>
                
                
			</div>
		</header>
	</div>
</div>
<div class="main">
<!-- content -->
	<section id="content">
		<article class="col1">
			<div class="pad_1">
				<h2>Tracking</h2>
				<img src="images/track.png">
				
			

			</div>
		</article>
		<article class="col2 pad_left1">
			<h2>Tracking</h2>
			

<h2 class="contact_info" style="margin-top:5px;">Enter any combination of tracking numbers,Each no seperated by comma's</h2><br> 
<div style="margin-top:23px;"><nav>
          <form id="form" action='http://uniexcourierandcargo.com/Track/tracking/' method="GET">
	AWB No : <input type="name" name="awb" value="">
	<input type="submit" name="submit" value="Search">
</form>

          </nav></div>
   
<div class="col2 pad_left1" id="" style="padding-left:4px; margin-left:-17px; width:633px;">
<h2>Tracking Details</h2>
<div id="">
<?php 
/*
$servername = "samedayexpress.in";
$username = "xcellentnew";
$password = "Thileepbe@7";
$dbname = "xcellentnew";


$conn = mysqli_connect($servername, $username, $password, $dbname) or die("Connection failed: " . mysqli_connect_error());

if(isset($_GET['awbno']) && $_GET['awbno'] != '')
{
	$awb_no = $_GET['awbno'];
	
	 $sql = "select  a.awbno,a.date,e.country,username,c.weight,b.email,c.bno,b.cname from booking a,dinfo b,sinfo c,cust d,country e where a.bid=b.bid and a.bid=c.bid and a.cid=d.cid and a.cno=e.cno and a.status='1'  and a.awbno='$awb_no' ";
                                    $result = $conn->query($sql);
                                    if ($result->num_rows > 0) {
                                       while($row = $result->fetch_assoc()) {
										   $bno = $row["bno"]
		?>


<div class="container" ng-app="myApp" ng-controller="customersCtrl"  data-ng-init="add()">
		<table rules="all" border="1" width="400px;">
		<tr>
			 <th>AWB No</th>
			 <td><?php echo $row["awbno"]; ?></td>
			</tr>
			 <tr>
			 <th>Booking Date</th>
			 <td><?php echo $row["date"]; ?></td>
			</tr>
			<tr>
			 <th>Shipper Name</th>
			 <td><?php echo $row["username"]; ?></td>
			</tr>
			<tr>
			 <th>Destination</th>
			 <td><?php echo $row["country"]; ?></td>
			</tr>
		
			
			<tr>
			 <th>Delivery Status</th>
			 <td ><?php $email =$row["email"]; 
			 
			       if($email == "") { echo "In Transit"; }
			        else if(strpos($email, "No Shipments Found") !== false ) { echo "In Transit-A"; }
			       else{ echo $email;}  ?></td>
			</tr>
			<tr>
			 <th>Consignee</th>
			 <td><?php echo $row["cname"]; ?></td>
			</tr>
		</table>



<?php
$handle = curl_init();
 if($bno == "9"){
	 $url = "http://web.samedayexpress.in/page/Tracking/Pace/track.php?awb=$awb_no";
 }
 else if($bno == "4"){
	  $url = "http://web.samedayexpress.in/page/Tracking/DPEX/track.php?awb=$awb_no";
 }else if($bno == "2"){
	 $url = "http://web.samedayexpress.in/page/Tracking/Aramax/track.php?awb=$awb_no";
 }else{
	 $url = "http://web.samedayexpress.in/page/Tracking/DHL/track.php?awb=$awb_no";
	 echo '<center>'; 
	 	 echo '<h3>Progress Details</h3>'; 
			echo '<table border="1">';
			echo '<tr><td>Action Date</td><td>Location</td></tr>';
			echo '<tr><td>'.$row["date"].'</td><td>'.$email.'</td></tr>';
			
			echo '</table>';
			 echo '</center>'; 
 }

 
// Set the url
curl_setopt($handle, CURLOPT_URL, $url);
// Set the result output to be a string.
curl_setopt($handle, CURLOPT_RETURNTRANSFER, true);
 
$output = curl_exec($handle);
 
curl_close($handle);
 
echo $output;
?>
</table>
<br><br>

</div>






</body>



		<?php
									   }} else {
									       
									       	$awb_no = $_GET['awbno'];
	
	 $sql = "select  a.awbno,a.date,e.country,username,c.weight,b.email,c.bno,b.cname from booking a,dinfo b,sinfo c,cust d,country e,vinfo f where a.bid=b.bid and a.bid=f.bid and a.bid=c.bid and a.cid=d.cid and a.cno=e.cno and a.status='1'  and f.fwdno='$awb_no' ";
                                    $result = $conn->query($sql);
                                    if ($result->num_rows > 0) {
                                       while($row = $result->fetch_assoc()) {
										   $bno = $row["bno"]
		?>


<div class="container" ng-app="myApp" ng-controller="customersCtrl"  data-ng-init="add()">
		<table rules="all" border="1" width="400px;">
		<tr>
			 <th>AWB No</th>
			 <td><?php echo $row["awbno"]; ?></td>
			</tr>
			 <tr>
			 <th>Booking Date</th>
			 <td><?php echo $row["date"]; ?></td>
			</tr>
			<tr>
			 <th>Shipper Name</th>
			 <td><?php echo $row["username"]; ?></td>
			</tr>
			<tr>
			 <th>Destination</th>
			 <td><?php echo $row["country"]; ?></td>
			</tr>
		
		
			<tr>
			 <th>Delivery Status</th>
			 <td ><?php 
			  // echo "ff". strpos($email, "No Shipments Found") ;
			 $email =$row["email"]; 
			       if($email == "") { echo "In Transit"; }
			     
			       else if(strpos($email, "No Shipments Found") !== false ) { echo "In Transit"; }
			       else{ echo $email;} 
			 ?></td>
			</tr>
				<tr>
			 <th>Consignee</th>
			 <td><?php echo $row["cname"]; ?></td>
			</tr>
		</table>



<?php
$handle = curl_init();
 if($bno == "9"){
	 $url = "http://web.samedayexpress.in/page/Tracking/Pace/track.php?awb=$awb_no";
 }
 else if($bno == "4"){
	  $url = "http://web.samedayexpress.in/page/Tracking/DPEX/track.php?awb=$awb_no";
 }else if($bno == "2"){
	 $url = "http://web.samedayexpress.in/page/Tracking/Aramax/track.php?awb=$awb_no";
 }else{
	// $url = "http://web.samedayexpress.in/page/Tracking/DHL/track.php?awb=$awb_no";
	$url ="";
	 echo '<h3>Progress Details</h3>'; 
			echo '<table border="1">';
			echo '<tr><th>Action Date</th><th>Location</th></tr>';
			echo '<tr><th>'.$row["date"].'</th><th>'.$email.'</th></tr>';
			
			echo '</table>';
 }

 
// Set the url
curl_setopt($handle, CURLOPT_URL, $url);
// Set the result output to be a string.
curl_setopt($handle, CURLOPT_RETURNTRANSFER, true);
 
$output = curl_exec($handle);
 
curl_close($handle);
 
echo $output;
?>
</table>
<br><br>

</div>

<?php									       
	
	}}else{
	  	$awb_no = $_GET['awbno'];
	
	 $sql = "select  a.awbno,a.date,e.country,username,c.weight,b.cname from booking1 a,dinfo b,sinfo c,cust d,country e,vinfo f where a.bid=b.bid and a.bid=f.bid and a.bid=c.bid and a.cid=d.cid and a.cno=e.cno and a.status='2'  and a.awbno='$awb_no' ";
                                    $result = $conn->query($sql);
                                    if ($result->num_rows > 0) {
                                       while($row = $result->fetch_assoc()) {
										   $bno = $row["bno"]
		?>


<div class="container" ng-app="myApp" ng-controller="customersCtrl"  data-ng-init="add()">
		<table rules="all" border="1" width="400px;">
		<tr>
			 <th>AWB No</th>
			 <td><?php echo $row["awbno"]; ?></td>
			</tr>
			 <tr>
			 <th>Booking Date</th>
			 <td><?php echo $row["date"]; ?></td>
			</tr>
			<tr>
			 <th>Shipper Name</th>
			 <td><?php echo $row["username"]; ?></td>
			</tr>
			<tr>
			 <th>Destination</th>
			 <td><?php echo $row["country"]; ?></td>
			</tr>
		
		
			<tr>
			 <th>Delivery Status</th>
			 <td ><?php echo "Booking Shipment" ?></td>
			</tr>
				<tr>
			 <th>Consignee</th>
			 <td><?php echo $row["cname"]; ?></td>
			</tr>
		</table>



<br><br>

</div>

<?php									       
	
	}
                                    }else{
	?>
	<?php 

$servername = "localhost";
$username = "uniex_track";
$password = "track@2017";
$dbname = "uniex_track";


$conn = mysqli_connect($servername, $username, $password, $dbname) or die("Connection failed: " . mysqli_connect_error());


	$awb_no = $_GET['awbno'];
		 $sql = "select * from tracking a,vendors b where a.awb_no ='$awb_no' and a.vendor=b.name ";
		// echo $sql;
                                    $result = $conn->query($sql);
                                    if ($result->num_rows > 0) {
                                     while($row = $result->fetch_assoc()) {

	
	
		
		$link = str_replace("awbno", $row["fwd_no"],$row["link"])
		?>


<div class="container" ng-app="myApp" ng-controller="customersCtrl"  data-ng-init="add()">
		<table rules="all" border="1" width="400px;">
		<tr>
			 <th>AWB No</th>
			 <td><?php echo $row["awb_no"]; ?></td>
			</tr>
			<tr>
			 <th>FWD No</th>
			 <td><a target="_blank" href="<?php echo $link; ?>"><?php echo $row["fwd_no"]; ?></a></td>
			</tr>
			<tr>
			 <th>Booking Date</th>
			 <td><?php echo $row["date"]; ?></td>
			</tr>
			<tr>
			 <th>Shipper Name</th>
			 <td><?php echo $row["customer_name"]; ?></td>
			</tr>
			<tr>
			 <th>Destination</th>
			 <td><?php echo $row["destination"]; ?></td>
			</tr>
			<!--<tr>
			 <th>Vendor</th>
			 <td><?php echo $row["vendor"]; ?></td>
			</tr>
			<tr> 
			 <th>Weight</th>
			 <td><?php echo $row["weight"]; ?></td>
			</tr> -->
			<tr>
			 <th>Delivery Status</th>
			 <td ><?php echo $row["fwd_no"];?></td>
			</tr>
			<tr>
			 <th>Received Name</th>
			 <td><?php echo $row["received_name"]; ?></td>
			</tr>
			<tr>
			 <th>Delivery Date&Time</th>
			 <td><?php echo $row["delivery_date_time"]; ?></td>
			</tr>
		</table>

<table width='88%' style='font-size:11px;' width='50%' border='0' align='center' cellpadding='5' class='run' cellspacing='1' bgcolor='Gray'>
		
		<tr><td width='50%' colspan='4' align='left' height='17' class='run_redbold' align='left' bgcolor='#FFFFFF'>&nbsp;<strong><span style='color:red;'>Shipment Progress for AWB No.<?php echo $row["awb_no"]; ?></span></strong></td></tr>

    <h2></h2>
</table>
</div>
	<?php 
                                       }
	
}else {
	       echo "Invalid AWB NO";  
     	}
	}
									   }
}
}*/
?>
 
   </div>
    
    

</div>
				
          
            
            
           
			

                   
            		</article>
	</section>
<!-- / content -->
</div>



<div class="body2">
	<div class="main">
<!-- footer -->
		
			<footer>
			<p>Copyright@ Uniex 2022 All Rights Reserved .</p>
             <center><nav style="float:right; margin-right:150px; ">
						<ul id="menu1" style="margin-top:-33px;">
							<li><a href="index.html">Home</a></li>
							<li><a href="about.html">About us</a></li>
							<li><a href="tracking.php">Tracking</a></li>
							<li><a href="service.html">Our Service</a></li>
							<li><a href="network.html">Network</a></li>
                            <li><a href="contact.html">Contacts</a></li>
                           
						</ul>
                         
					</nav> </center>
                    </p>
		</footer>
		
<!-- / footer -->
	</div>
</div>
<script type="text/javascript"> Cufon.now(); </script>
</body>

</html>