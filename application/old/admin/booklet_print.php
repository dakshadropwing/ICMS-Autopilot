 <script type="text/javascript" language="javascript">
       function CallPrint()
       {         
	  // alert("very bad");                                                                           
         var answer = confirm("Do You Want to Print The Case?");
         if (answer)
         {                                                                          
                 var prtContent = document.getElementById('manif');                                                                          
                 var WinPrint = window.open('','','left=0,top=0,width=1400,height=800,toolbar=0,scrollbars=0,status=0');
                 WinPrint.document.write(prtContent.innerHTML);                                                                          
                 WinPrint.document.close();                                                                          
                 WinPrint.focus();                                                                          
                 WinPrint.print();                                                                          
         }
         }
</script>
<?php 
					/*****Table shows only when update button would be clicked ******/
				include('../connection.php');	
					$vname=$_REQUEST['reven'];
					 $cname=$_REQUEST['recomp'];
					
					
					 
					/*$search = "select sh.*,man.*,cu.* from t_ship_details AS sh LEFT JOIN t_manifest AS man ON sh.f_vendornam=man.f_custno LEFT JOIN t_cust_details AS cu ON cu.f_cust_id=sh.f_customer where sh.f_customer!=''";*/
					
					//$search ="select sh.*,ve.*,cu.*,ma.* from t_ship_details AS sh LEFT JOIN t_vendor_details AS ve ON sh.f_vendornam=ve.f_vendor_id LEFT JOIN t_cust_details AS cu ON sh.f_customer=cu.f_cust_id LEFT JOIN t_manifest AS ma ON sh.f_manifest_no = ma.f_manno  where sh.f_customer!=''";
					
					 $search = "select bk.*,cu.*,ve.* from t_booklet AS bk LEFT JOIN t_cust_details AS cu ON cu.f_cust_id=bk.f_comname LEFT JOIN t_vendor_details As ve On ve.f_vendor_id=bk.f_vendorna where bk.f_bkid!=''";
					if($vname!='')
					{
					 $search=$search." and bk.f_vendorna='$vname'";
					}
					elseif($cname!='')
					{
					 $search=$search." and bk.f_comname='$cname'";
					}
					
					elseif( $cname='' && $vname='')
					{
					$search=$search." and bk.f_vendorna='$vname' and bk.f_comname='$cname'";
					}
					elseif($cname=="" && $vname==""){  $search=$search."Record is not found";}
					//echo $search;
					$search_qry = mysql_query($search);
					
					$rw=mysql_num_rows($search_qry);
					if($rw>0)
					{
  					?>
<link href="stylesheet.css" rel="stylesheet" type="text/css">

<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
<table width="87%" border="0" align="center" cellpadding="0" cellspacing="0" id="manif">
  <tr>
    <td align="center" valign="top"><table width="80%" border="0" align="center" cellpadding="0" cellspacing="0" style="border:1px solid #cccccc;" >
      <tr>
        <td height="180" colspan="12" align="center" valign="top" class="formtxt"><img src="images/new_ico/logo_1.jpg" alt="" width="202" height="65" align="center">
        <br />
        <span class="formtxt">	1A/1,IST FLOOR,RAM MANSION<br>
			363,PANTHEON ROAD<br>
			NEAR CO OPTEX<br>
			EGMORE CHENNAI-600008<br>
			PH:43508196/45508124<br>
        </span>        </td>
      </tr>
      <tr>
        <td height="30" colspan="12" align="center" valign="top" class="formtxt"><hr/></td>
        </tr>
      <tr>
        <td width="6%" align="center" valign="top" class="formtxt">Sl.No</td>
        <td width="6%" align="center" valign="top" class="formtxt">Awb No</td>
        
        <td width="9%" height="30" align="center" valign="top" class="formtxt">Company</td>
     
        <td width="9%" align="center" valign="top" class="formtxt">Vendor</td>
        <td width="8%" align="center" valign="top" class="formtxt">Status</td>
        <td width="10%" align="center" valign="top" class="formtxt">Date</td>
      </tr>
      <?php
			
			    $ss=1;
				while($rows=mysql_fetch_array($search_qry))
						{				
		$sss=$ss++;
				$aa=$rows['f_awb'];
				$company=$rows['f_comp_name'];
				$ven=$rows['f_vendor'];
				$sts=$rows['f_bstatus'];
				$dat=$rows['f_issued'];
			    
			?>
      <tr>
        <td align="center" valign="middle" class="tttxppp"><?php echo $sss;?></td>
        <td align="center" valign="middle" class="tttxppp"><?php echo $aa;?></td>
      
        <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $company;?></td>
      
       <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $ven;?></td>
        <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $sts;?></td>
        <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $dat;?></td>
      </tr>
      <?php
			
			}
			?>
    </table></td>
  </tr>
  <tr>
    <td height="30" align="center" valign="middle">
    <?php
                        }
						// rw if 
                        else// rw else
                        {
                        echo "No Records Are Found";
                        }
                                                ?></td>
  </tr>
  
</table>

<input type="submit" name="print" id="print" value="Print" onclick="CallPrint();" />
<input type="submit" name="back" id="back" value="Back" onclick="javascript: history.go(-1)" />
