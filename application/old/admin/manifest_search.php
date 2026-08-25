<?php
include("session_making.php");
include('../connection.php');
?>

<script language="JavaScript" src="calendar_eu.js"></script>
<link rel="stylesheet" href="calendar.css" />
<script language="javascript" src="showcalendar.js"></script>

<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />


<body>
<table width="900" border="0" align="center" cellpadding="0" cellspacing="0">
  <tr>
    <td align="center" valign="top"></td>
  </tr>
  <tr>
    <td align="left" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="left" valign="top"><table width="100%" border="0" cellspacing="0" cellpadding="0">
      <tr>
        <td width="27" align="left" valign="top" class="tbtoplft"></td>
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Manifest Reports</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="middle" bgcolor="#F2FAFD">
        <br/><form id="form1" name="form1" method="post" >
          <table width="300" border="0" cellspacing="0" cellpadding="0">

            <tr>
              <td width="123" height="30" align="left" valign="middle" class="formtxt">Vendorr Name</td>
              <td width="177" height="30" align="left" valign="middle"><label>
              <select name="reven" id="reven">
                <option value="">-[select]-</option>
                <?php
												$qry3="select * from t_vendor_details";
												$sql3=mysql_query($qry3);
												while($rows3=mysql_fetch_array($sql3))
												{
												$name=$rows3['f_vendor'];
												$id=$rows3['f_vendor_id'];
												echo "<option value='$id'>$name</option>";												
                                            } ?>
              </select>
              </label></td>
            </tr>
            <tr>
              <td height="30" align="left" valign="middle" class="formtxt">AWB No</td>
              <td height="30" align="left" valign="middle"><label>
                <input name="reawb" type="text" id="reawb" size="15">
              </label></td>
            </tr>
            <tr>
              <td height="30" colspan="2" align="center" valign="middle" class="formtxt"><label>
                <input type="submit" name="reserch" id="reserch" value="Search" />
              </label></td>
              </tr>
          </table>
          <br />
          <?php 
					include('../connection.php');
					/*****Table shows only when update button would be clicked ******/
					if(isset($_REQUEST['reserch']))
					{ 
					 $name=$_REQUEST['reven'];
					 $awno=$_REQUEST['reawb'];
					
					 
					
				// $search = "select sh.*,aw.*,cu.*,ve.* from t_ship_details AS sh LEFT JOIN t_country AS aw ON aw.f_counid=sh.f_destination LEFT JOIN t_cust_details AS cu ON cu.f_cust_id=sh.f_company LEFT JOIN t_vendor_details AS ve ON ve.f_vendor_id=sh.f_vendornam where 1";
				
				$search = "select sh.*,cu.* from t_ship_details AS sh LEFT JOIN t_cust_details AS cu ON cu.f_cust_id=sh.f_company  where sh.f_ship_id!='' and f_manifest!=''";
				
				    if($name!='')
					{
					  $search=$search." and f_vendornam='$name'";
					}
					elseif($awno!='')
					{
					  $search=$search." and f_awb_no='$awno'";
					}
					
					elseif($awno!='' && $name!='')
					{
					   $search=$search." and f_vendornam='$name' and f_awb_no='$awno'";
					}
					elseif( $awbno=="" && $name==""){  $search=$search."Record is not found";}
					
				//echo $search;
					$search_qry=mysql_query($search);

					$rw=mysql_num_rows($search_qry);
					if($rw>0)
					{
  					?>
          <table width="98%" border="0" align="center" cellpadding="0" cellspacing="0" style="border:1px solid #cccccc;" >

            <tr>
              <td width="6%" align="center" valign="middle" class="formtxt" id="boordow">Sl.No</td>
              <td width="6%" align="center" valign="middle" class="formtxt" id="boordow">Awb No</td>
              <td width="8%" align="center" valign="middle" class="formtxt" id="boordow">Manifest No</td>
              <td width="9%" height="30" align="center" valign="middle" class="formtxt" id="boordow">Company</td>
              <td width="10%" height="30" align="center" valign="middle" class="formtxt" id="boordow">Origin</td>
              <td width="10%" height="30" align="center" valign="middle" class="formtxt" id="boordow">Destination</td>
              <td width="9%" height="30" align="center" valign="middle" class="formtxt" id="boordow">Package</td>
              <td width="8%" align="center" valign="middle" class="formtxt" id="boordow">View</td>
              </tr>
            <?php
			
			    $ss=1;
				while($rows=mysql_fetch_array($search_qry))
						{				
		$sss=$ss++;
				$aa=$rows['f_awb_no'];
				$invoi=$rows['f_manifest'];
				$company=$rows['f_comp_name'];
				$ori=$rows['f_origin'];
				$dest=$rows['f_destination'];
				$charg=$rows['f_charged_weight'];
				$dat=$rows['f_booking_date'];
				$pac=$rows['f_stuff_type'];
				$cons=$rows['f_consignee_name'];
				$ven=$rows['f_vendor'];
				$wei=$rows['f_charged_weight'];
				$tot=$rows['f_total_amount'];
			    $cid=$rows['f_ship_id'];
				$ra=$rows['f_rateby'];
			?>
            <tr>
              <td align="center" valign="middle" class="tttxppp" id="boordow"><?php echo $sss;?></td>
              <td align="center" valign="middle" class="tttxppp" id="boordow"><?php echo $aa;?></td>
              <td align="center" valign="middle" class="tttxppp" id="boordow"><?php echo $invoi;?></td>
              <td height="30" align="center" valign="middle" class="tttxppp" id="boordow"><?php echo $company;?></td>
              <td height="30" align="center" valign="middle" class="tttxppp" id="boordow"><?php echo $ori;?></td>
              <?php
												       if($ra=="Zone")
													   {
													      
													       $sel = "select * from t_zone_country where f_conid='$dest'";
														   $fet = mysql_query($sel);
														   $fetc = mysql_fetch_array($fet);
														   $sr=$fetc['f_zocountry'];
												              
												     }
                                                       elseif($ra=="Special")
													   {
													      
													       $sel1 = "select * from t_country where f_counid='$dest'";
														   $fet1 = mysql_query($sel1);
														   $fetc1 = mysql_fetch_array($fet1); 
														   $sr=$fetc1['f_country']; 
														  } 
														  ?>
              <td height="30" align="center" valign="middle" class="tttxppp" id="boordow"><?php echo $sr;?></td>
              <td height="30" align="center" valign="middle" class="tttxppp" id="boordow"><?php echo $pac;?></td>
              <td height="30" align="center" valign="middle" class="gr" id="boordow"><a href="manifest_reprint.php?mid=<?php echo $invoi; ?>" class="gr">view</a></td>
              </tr>
            <?php
			
			}
			?>
          </table>
          <?php
                        }}
						// rw if 
                        else// rw else
                        {
                        echo "No Records Are Found";
                        }
                                                ?>
          <br />
        </form>          </td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tbdowlft">&nbsp;</td>
        <td align="center" valign="middle" class="tbdowbg">&nbsp;</td>
        <td align="left" valign="top" class="tbdowrit">&nbsp;</td>
      </tr>
    </table></td>
  </tr>
  <tr>
    <td align="center" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="center" valign="top"><?php include("admin_footer.php");?></td>
  </tr>
</table>
</body>
</html>
