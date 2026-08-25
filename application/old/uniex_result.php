 
 <?php

$servername = "localhost";
$username = "uniex_track";
$password = "track@2017";
$dbname = "uniex_track";

// Create connection
$conn = mysqli_connect($servername, $username, $password, $dbname);
echo "connection success";
// Check connection
if (!$conn) {
    die("Connection failed: " . mysqli_connect_error());
}
$awb= $_POST['awb'];

$sql = "SELECT * FROM tracking WHERE awb_no = '$awb'";
$result = dbQuery($sql);
$no = dbNumRows($result);
if($no == 1){
				
while($data = dbFetchAssoc($result)) {
extract($data);


?>
<!DOCTYPE html>
<html>
    <head>
	<script src="https://ajax.googleapis.com/ajax/libs/angularjs/1.6.4/angular.min.js"></script>
<style>
.fl_none{
  float: none;
  margin: 0px auto;
}
.dhl_title{
  color:#333;
  text-align: center;
  padding:25px 0px 15px 0px;
  font-size: 20px;
}
.dhl_bg{
    margin: 20px 0px 40px 0px;
    border: 1px solid #ccc;
    border-radius: 3px;
    min-height: 350px;
}
.dhl_searchform ul{
  margin: 0px;
  padding:20px;
}
.dhl_searchform ul li{
  list-style: none;
  margin-bottom: 15px;
}
.dhl_searchform ul li label{
  font-size: 14px;
  color: #666;
  font-weight: 400;
}
.dhl_searchform ul li input[type="text"],
.dhl_searchform ul li select{
  padding: 5px 10px;
  border:1px solid #ccc;
  border-radius: 3px;
  width: 100%;
}
.pad_0{
  padding: 0px;
}
.dhl_searchform button{
  background: #4285F4;
  color: #fff;
  box-shadow: 0 2px 5px 0 rgba(0, 0, 0, 0.16), 0 2px 10px 0 rgba(0, 0, 0, 0.12);
  border:1px solid #4285F4;
  border-radius: 2px;
  float: right;
  padding: 6px 12px;
  font-size: 13px;
  line-height: 1.42857143;
  font-weight: 400;
  text-align: center;
  vertical-align: middle;
}
.table_style{
  float: none;
  margin: 0px auto;
  border:1px solid #EDECEC;
}
#show_table{
  margin-bottom: 100px;
}
.table_style tr th{
  background: #EDECEC;
  padding:12px 15px;
  font-weight: normal;
  font-size: 14px;
  text-align: left;
}
.table_style tr{
  border-bottom: 1px solid #ccc;
}
.table_style tr td{
  font-size: 14px;
  color: #333;
  opacity: 0.7;
  padding: 11px 15px;
}
.opaci_1{
  opacity: 1 !important;
}
.table_style .action_btn span{
  cursor: pointer;
  color: #fff;
  font-size: 14px;
  padding:5px 10px;
  border-radius: 3px;
}
.edit_bn{
  background: #4285F4;
}
.delete_bn{
  background: #F44336;
}
</style>
 
	</head>
<body>
 <div class="container" ng-app="myApp" ng-controller="customersCtrl"  data-ng-init="add()">
			
			
			 <div class="container dhl_container"><!--container-->
        

          <div class="col-md-6 pad_0 fl_none"><!--fl_none-->

            <div class="dhl_bg" style="min-height:auto;"><!--dhl_bg-->
                <div class="dhl_title">
                  Tracking Details
                </div>
                 

 <table width='88%' class='run' border='0' align='center' style='font-size:11px;' cellpadding='4' class='literal' cellspacing='1' bgcolor='Gray'><tr>
		
		<td width='40%' align='left' height='17' class='run_redbold' align='left' bgcolor='#FFFFFF'>&nbsp;<strong><font size="2">AWB No.</font></strong></td>
		
		<td width='60%' class='track_run' height='17' align='left' bgcolor='#FFFFFF'>&nbsp;<font size="2"><?php echo $awb_no; ?></font></td></tr>
		
		<tr><td width='40%'  align='left' height='17' class='run_redbold' align='left' bgcolor='#FFFFFF'>&nbsp;<strong><font size="2">Booking Date</font></strong></td>		
		<td width='60%' class='track_run' height='17' align='left' bgcolor='#FFFFFF'>&nbsp;<font size="2"><?php echo $date; ?></font></td></tr>
		
		<tr><td width='40%' align='left' height='17' class='run_redbold' align='left' bgcolor='#FFFFFF'>&nbsp;<strong><font size="2">Shipper Name</font></strong></td>
		<td width='60%' class='track_run' height='17' align='left' bgcolor='#FFFFFF'>&nbsp;<font size="2"><?php echo $customer_name; ?></font></td></tr>
		
		<tr><td width='40%' align='left' height='17' class='run_redbold' align='left' bgcolor='#FFFFFF'>&nbsp;<strong><font size="2">Destination</font></strong></td>
		<td width='60%' class='track_run' height='17' align='left' bgcolor='#FFFFFF'>&nbsp;<font size="2"><?php echo $destination; ?></font></td></tr>
		
		<tr><td width='40%' align='left' height='17' class='run_redbold' align='left' bgcolor='#FFFFFF'>&nbsp;<strong><font size="2">Weight</font></strong></td>
		<td width='60%' class='track_run' height='17' align='left' bgcolor='#FFFFFF'>&nbsp;<font size="2"><?php echo $weight; ?></font></td></tr>
		
		
		<tr><td width='40%' align='left' height='17' class='run_redbold' align='left' bgcolor='#FFFFFF'>&nbsp;<strong><font size="2">Reciver Name</font><strong></td>
		<td width='60%' class='track_run' height='17' align='left' bgcolor='#FFFFFF'>&nbsp;<font size="2"> <?php echo $received_name; ?></font></td></tr>
		<tr><td width='40%' align='left' height='17' class='run_redbold' id="forward" align='left' bgcolor='#FFFFFF'>&nbsp;<strong><font size="2">Forwarding No</font><strong></td>
		<td width='60%' class='track_run' height='17' align='left' bgcolor='#FFFFFF'>&nbsp;<font size="2"> <?php echo $fwd_no; ?></font></td></tr>
		<tr><td width='40%' align='left' height='17' class='run_redbold' id="courier" align='left' bgcolor='#FFFFFF'>&nbsp;<strong><font size="2">Status</font><strong></td>
		<td width='60%' class='track_run' height='17' align='left' bgcolor='#FFFFFF' ng-repeat="abc in tracking" ng-if="$last">&nbsp;<font size="2">{{abc.message}} </font></td></tr>
		</tr>
		</table>
		
		<table class="table table-bordered table-striped table-hover" >
<tr class="car_bold col_dark_bold" align="center">
					<!--	<td><font color="Black" face="arial,verdana"><strong>Courier</strong></font></td> -->
							<td><font color="Black" face="arial,verdana"><strong>Date </strong></font></td>
							<td><font color="Black" face="arial,verdana"><strong>Location</strong></font></td>
							
							<td><font color="Black" face="arial,verdana"><strong>Activity</strong></font></td>
																														
						</tr>
  <tr class="car_bold col_dark_bold" align="center" ng-repeat="abc in tracking | orderBy:'$index':true"">
   <!-- <td>{{ abc.slug }}</td> -->
    
	 
         <td>{{ abc.checkpoint_time }}</td>
	  <td>{{ abc.location }}</td>
	   <td>{{abc.message}}</td>
	<!--	{{tracking}} -->
  </tr>
</table>									

            </div><!--end dhl_bg-->
	</div></div></div>

<script>
var app = angular.module('myApp', []);
app.controller('customersCtrl', function($scope, $http) {


$scope.add=function()
	{
	 
	
var id2="<?php echo $forward; ?>";
var id1="<?php echo $courier; ?>";
var id = id1 + '/'+id2
console.log(id,"hhh")
$http({
  method:'GET',
  url:'https://api.aftership.com/v4/trackings/' + id,
  
  headers: {'Content-Type': 'application/json','aftership-api-key':'523293c7-cc0b-492c-bdbe-7cac52ef031d'}
   //params: {
   // 'tracking_number': 770447060835,
	//'slug':'fedex'
  //}
})
    .then(function (response) {
	$scope.tracking=response.data.data.tracking.checkpoints
	
	console.log(response.data.data.tracking,"hdkdkhdk")});
	
	}
});

	
</script>	

<?php 

}//while

}//if
else {
echo '';
?>

<!doctype html>

<html>

<head>
    <meta charset="utf-8" />	    
    <title>International Courier Kerala</title>
	

</head>

   
	
<div class="slide">    
    </div>
        <main class="slide">
        <div class="fw">
            <section class="title">
                <header>
                    <h1><img src="deprixa_components/images/global/tracking-search.png" />Parcel Tracking</h1>					                   
                </header>
				<div class="media-left">
                    
                    </div>
            </section>
        </div>  
		<div class="container">
				<div class="page-content">					
					
					<div class="text-center">
						<h1><img src="deprixa_components/images/error.png" /></h1>
						<h3>Tracking number not found,</h3>
						<p><font color="#FF0000"><?php echo $awb; ?></font> check the number or Contact Us.</p>
						<div class="text-center"><a href="index.php" class="btn-system btn-small">Back To Home</a></div>
					</div>					
				</div>
		</div>
		</div>
		<!-- End Content -->

   <!-- Footer -->
 
    <!-- /Footer -->
    </div>

    <script src="deprixa_components/bundles/jquery"></script>
    <script src="deprixa_components/bundles/bootstrap"></script>
    <script src="deprixa_components/bundles/modernizr"></script>
    <script src="deprixa_components/scripts/CookieManager.js"></script>
    <script src="deprixa_components/scripts/MPD/Common/ga-events.js"></script>    
    <script src="deprixa_components/bundles/jqueryval"></script>
    <script src="deprixa_components/scripts/tracking.js"></script>
	 <script>
	function myFunction() {
		window.print();
	}
	</script>
</body>
</html>
<?php 
}//else
?>

</body>
</html>